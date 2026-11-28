import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import { AntivirusSimule } from '../documents/antivirus';
import { deposerDocument, type DepsDocuments } from '../documents/service';
import { ErreurSeance, saisirSeance } from '../seances/service';
import { InMemoryStorageService } from '../stockage/memoire';
import {
  annulerAction,
  cloturerAction,
  creerAction,
  envoyerRappels,
  ErreurAction,
  listerActions,
  lireAction,
  rouvrirAction,
} from './service';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('actions et séances de contrôle en base', () => {
  const db = getDb();
  const s = Date.now();
  const ids: Record<string, string> = {};
  let siege: Acteur;
  let gerant: Acteur;
  let collab: Acteur;
  let collab2: Acteur;
  const auj = new Date('2026-12-01T10:00:00Z');
  const deps: DepsDocuments = {
    db,
    stockage: new InMemoryStorageService(),
    antivirus: new AntivirusSimule(),
    environnement: 'test',
  };

  async function user(cle: string, role?: 'SIEGE_QUALITE') {
    const u = await db.utilisateur.create({
      data: {
        email: `test-ac-${cle}-${s}@exemple.fr`,
        nom: 'A',
        prenom: 'A',
        motDePasseHash: 'x',
        roleGlobal: role,
      },
    });
    ids[cle] = u.id;
    return u.id;
  }

  beforeAll(async () => {
    ids.region = (await db.region.create({ data: { nom: `Test-${s}-r` } })).id;
    ids.societe = (
      await db.societe.create({ data: { nom: `Test-${s}-s`, type: 'FRANCHISEE' } })
    ).id;
    ids.centre = (
      await db.centre.create({
        data: {
          nom: `Test-${s}-c`,
          ville: 'Metz',
          departement: '57',
          type: 'FRANCHISE',
          societeId: ids.societe!,
          regionId: ids.region!,
        },
      })
    ).id;
    siege = {
      id: await user('siege', 'SIEGE_QUALITE'),
      actif: true,
      roleGlobal: 'SIEGE_QUALITE',
      affectations: [],
    };
    gerant = {
      id: await user('gerant'),
      actif: true,
      affectations: [{ centreId: ids.centre!, role: 'GERANT' }],
    };
    collab = {
      id: await user('collab'),
      actif: true,
      affectations: [{ centreId: ids.centre!, role: 'COLLABORATEUR' }],
    };
    collab2 = {
      id: await user('collab2'),
      actif: true,
      affectations: [{ centreId: ids.centre!, role: 'COLLABORATEUR' }],
    };
    for (const [u, role] of [
      [gerant, 'GERANT'],
      [collab, 'COLLABORATEUR'],
      [collab2, 'COLLABORATEUR'],
    ] as const) {
      await db.affectation.create({ data: { utilisateurId: u.id, centreId: ids.centre!, role } });
    }
    for (const c of ['d1', 'd2']) {
      ids[c] = (
        await db.dossier.create({
          data: { centreId: ids.centre!, code: `P-T${s}${c}`, refHash: `h-${s}-${c}` },
        })
      ).id;
    }
  });
  afterAll(async () => {
    const u = ['siege', 'gerant', 'collab', 'collab2'].map((k) => ids[k]!);
    await db.journalActivite.deleteMany({ where: { utilisateurId: { in: u } } });
    await db.notification.deleteMany({ where: { utilisateurId: { in: u } } });
    await db.seanceControle.deleteMany({ where: { dossierId: { in: [ids.d1!, ids.d2!] } } });
    await db.accesDocument.deleteMany({ where: { document: { centreId: ids.centre } } });
    await db.documentVersion.deleteMany({ where: { document: { centreId: ids.centre } } });
    await db.document.deleteMany({ where: { centreId: ids.centre } });
    await db.action.deleteMany({ where: { centreId: ids.centre } });
    await db.dossier.deleteMany({ where: { centreId: ids.centre } });
    await db.affectation.deleteMany({ where: { centreId: ids.centre } });
    await db.centre.deleteMany({ where: { id: ids.centre } });
    await db.utilisateur.deleteMany({ where: { id: { in: u } } });
    await db.societe.deleteMany({ where: { id: ids.societe } });
    await db.region.deleteMany({ where: { id: ids.region } });
    await db.$disconnect();
  });

  const entree = (extra: object = {}) => ({
    centreId: ids.centre!,
    titre: 'Contrôle à 6 mois',
    type: 'CONTROLE_EFFICACITE',
    echeance: '2026-12-12',
    ...extra,
  });
  const complete = (extra: object = {}) => ({
    realisee: true,
    dateRealisee: '2026-11-30',
    evolution: 'STABLE' as const,
    satisfaction: 'SATISFAIT' as const,
    confirmeSansNomPatient: true,
    terminer: true,
    ...extra,
  });
  let a1 = '';
  let a2 = '';

  it('refuse une action sans échéance valable, hors centre ou avec un responsable étranger', async () => {
    await expect(creerAction(db, siege, entree({ echeance: '' }), auj)).rejects.toBeInstanceOf(
      ErreurAction,
    );
    await expect(creerAction(db, siege, entree({ echeance: '2026-11-01' }), auj)).rejects.toThrow(
      /passée/,
    );
    await expect(creerAction(db, siege, entree({ responsableId: siege.id }), auj)).rejects.toThrow(
      /appartenir/,
    );
    await expect(creerAction(db, collab, entree(), auj)).rejects.toBeInstanceOf(ErreurAction);
  });

  it('crée une action sur deux dossiers, assignée à un collaborateur, et la notifie', async () => {
    const a = await creerAction(
      db,
      siege,
      entree({ responsableId: collab.id, dossierIds: [ids.d1!, ids.d2!] }),
      auj,
    );
    a1 = a.id;
    expect(a.statut).toBe('OUVERTE');
    expect(await db.actionDossier.count({ where: { actionId: a.id } })).toBe(2);
    expect(
      await db.notification.count({ where: { utilisateurId: collab.id, type: 'ACTION_ASSIGNEE' } }),
    ).toBe(1);
    const b = await creerAction(db, siege, entree({ titre: 'Autre tâche', type: 'AUTRE' }), auj);
    a2 = b.id;
    expect(
      await db.notification.count({ where: { utilisateurId: gerant.id, type: 'ACTION_CREEE' } }),
    ).toBe(1);
  });

  it('montre au collaborateur ses seules tâches, au gérant toutes celles du centre', async () => {
    expect((await listerActions(db, collab)).map((x) => x.id)).toEqual([a1]);
    expect(await listerActions(db, collab2)).toHaveLength(0);
    expect(await listerActions(db, gerant)).toHaveLength(2);
  });

  it('contrôle la saisie d’une séance : note sans identité, confirmation, champs, assignation', async () => {
    await expect(
      saisirSeance(db, collab, a1, ids.d1!, complete({ note: 'Mme Dupont ravie' }), auj),
    ).rejects.toThrow(/civilité/);
    await expect(
      saisirSeance(db, collab, a1, ids.d1!, complete({ confirmeSansNomPatient: false }), auj),
    ).rejects.toThrow(/Il manque/);
    await expect(
      saisirSeance(db, collab, a1, ids.d1!, complete({ evolution: '' }), auj),
    ).rejects.toThrow(/évolution/);
    await expect(saisirSeance(db, collab2, a1, ids.d1!, complete(), auj)).rejects.toBeInstanceOf(
      ErreurSeance,
    );
    await expect(
      saisirSeance(db, collab, a1, '00000000-0000-7000-8000-000000000000', complete(), auj),
    ).rejects.toThrow(/dossier/);
  });

  it('accepte un enregistrement partiel (action en cours) mais refuse de valider tant qu’il reste un dossier', async () => {
    await saisirSeance(
      db,
      collab,
      a1,
      ids.d1!,
      { realisee: true, confirmeSansNomPatient: false, terminer: false },
      auj,
    );
    expect((await db.action.findUniqueOrThrow({ where: { id: a1 } })).statut).toBe('EN_COURS');
    await saisirSeance(db, collab, a1, ids.d1!, complete(), auj);
    await expect(cloturerAction(db, collab, a1, auj)).rejects.toThrow(/1 dossier/);
    await saisirSeance(
      db,
      collab,
      a1,
      ids.d2!,
      { realisee: false, confirmeSansNomPatient: true, terminer: true },
      auj,
    );
    await cloturerAction(db, collab, a1, auj);
    expect((await db.action.findUniqueOrThrow({ where: { id: a1 } })).statut).toBe('CLOTUREE');
    await expect(saisirSeance(db, collab, a1, ids.d1!, complete(), auj)).rejects.toThrow(
      /plus modifiable/,
    );
  });

  it('ne met ni la note ni les valeurs de santé dans le journal', async () => {
    const lignes = await db.journalActivite.findMany({
      where: { entiteId: a1, action: 'seance.saisie' },
    });
    expect(lignes.length).toBeGreaterThan(0);
    expect(JSON.stringify(lignes.map((l) => l.apres))).not.toMatch(/STABLE|SATISFAIT/);
  });

  it('réserve l’annulation au siège et la réouverture au siège qualité, avec motif', async () => {
    await expect(annulerAction(db, gerant, a2)).rejects.toBeInstanceOf(ErreurAction);
    await expect(rouvrirAction(db, gerant, a1, 'Erreur de saisie')).rejects.toBeInstanceOf(
      ErreurAction,
    );
    await expect(rouvrirAction(db, siege, a1, '')).rejects.toThrow(/motif/);
    await rouvrirAction(db, siege, a1, 'Erreur de saisie');
    expect((await db.action.findUniqueOrThrow({ where: { id: a1 } })).statut).toBe('OUVERTE');
    expect(
      await db.notification.count({ where: { utilisateurId: collab.id, type: 'ACTION_ROUVERTE' } }),
    ).toBe(1);
    await annulerAction(db, siege, a2);
    expect((await db.action.findUniqueOrThrow({ where: { id: a2 } })).statut).toBe('ANNULEE');
    await expect(rouvrirAction(db, siege, a2, 'Test')).rejects.toThrow(/ne peut pas/);
  });

  it('envoie un rappel d’échéance, puis un seul rappel de retard', async () => {
    const r1 = await envoyerRappels(db, new Date('2026-12-11T01:00:00Z'));
    expect(r1.proches).toBeGreaterThanOrEqual(1);
    const nb = () =>
      db.notification.count({
        where: { utilisateurId: collab.id, type: { in: ['ACTION_ECHEANCE', 'ACTION_RETARD'] } },
      });
    expect(await nb()).toBe(1);
    await envoyerRappels(db, new Date('2026-12-11T01:00:00Z'));
    expect(await nb()).toBe(1);
    await envoyerRappels(db, new Date('2026-12-14T01:00:00Z'));
    expect(await nb()).toBe(2);
    await envoyerRappels(db, new Date('2026-12-15T01:00:00Z'));
    expect(await nb()).toBe(2);
  });

  it('laisse un collaborateur déposer une preuve seulement pour une tâche qui lui est assignée', async () => {
    const pdf = Buffer.from('%PDF-1.7 preuve');
    const base = { centreId: ids.centre!, nomFichier: 'preuve.pdf', contenu: pdf };
    await expect(deposerDocument(deps, collab, base)).rejects.toThrow();
    await expect(deposerDocument(deps, collab2, { ...base, actionId: a1 })).rejects.toThrow();
    const r = await deposerDocument(deps, collab, { ...base, actionId: a1 });
    expect(r).toBeTruthy();
    // Le lien est conservé : la preuve apparaît dans la tâche.
    const doc = await db.document.findUnique({ where: { id: r.documentId } });
    expect(doc?.actionId).toBe(a1);
    const lue = await lireAction(db, collab, a1!);
    expect(lue?.preuves.map((p) => p.id)).toContain(r.documentId);
    // Une tâche inconnue est refusée, même pour un gérant.
    await expect(
      deposerDocument(deps, collab, { ...base, actionId: '00000000-0000-7000-8000-000000000000' }),
    ).rejects.toThrow();
  });
});
