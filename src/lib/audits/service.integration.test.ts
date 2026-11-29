import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import { AntivirusSimule } from '../documents/antivirus';
import { type DepsDocuments, listerDocuments } from '../documents/service';
import { InMemoryStorageService } from '../stockage/memoire';
import {
  ajouterNote,
  annulerAudit,
  changerControleurAudit,
  cloturerAudit,
  confirmerConstat,
  ErreurAudit,
  lireAudit,
  ouvrirAudit,
  planifierAudit,
  deposerRapportAudit,
  rattacherRapport,
} from './service';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('audits en base', () => {
  const db = getDb();
  const s = Date.now();
  const ids: Record<string, string> = {};
  let siege: Acteur;
  let ctrl: Acteur;
  let autreCtrl: Acteur;
  let gerant: Acteur;
  const auj = new Date('2026-12-01T10:00:00Z');

  async function user(cle: string, role?: 'SIEGE_QUALITE' | 'CONTROLEUR') {
    const u = await db.utilisateur.create({
      data: {
        email: `test-a-${cle}-${s}@exemple.fr`,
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
    ctrl = {
      id: await user('ctrl', 'CONTROLEUR'),
      actif: true,
      roleGlobal: 'CONTROLEUR',
      affectations: [],
    };
    autreCtrl = {
      id: await user('ctrl2', 'CONTROLEUR'),
      actif: true,
      roleGlobal: 'CONTROLEUR',
      affectations: [],
    };
    gerant = {
      id: await user('gerant'),
      actif: true,
      affectations: [{ centreId: ids.centre!, role: 'GERANT' }],
    };
    await db.affectation.create({
      data: { utilisateurId: gerant.id, centreId: ids.centre!, role: 'GERANT' },
    });
    const ref = await db.referentiel.create({
      data: {
        code: `TEST-A-${s}`,
        revision: '1',
        miseAJourLe: new Date('2026-01-01'),
        applicableDepuis: new Date('2026-01-01'),
        actif: false,
        criteres: {
          create: {
            code: 'C',
            libelle: 'Critère de test',
            ordre: 99,
            engagements: { create: [{ libelle: 'Eng audit', ordre: 1 }] },
          },
        },
      },
      include: { criteres: { include: { engagements: true } } },
    });
    ids.ref = ref.id;
    ids.eng = ref.criteres[0]!.engagements[0]!.id;
    await db.score.create({
      data: {
        centreId: ids.centre!,
        engagementId: ids.eng,
        jour: new Date('2026-12-01'),
        valeurPct: 45,
      },
    });
    for (const etape of ['AUTO_EVALUATION', 'RECEVABILITE'] as const) {
      await db.etapeParcours.create({
        data: { centreId: ids.centre!, etape, statut: 'FAIT', date: new Date('2026-06-01') },
      });
    }
    ids.doc = (
      await db.document.create({
        data: {
          centreId: ids.centre!,
          titre: 'Fichier centre',
          visibilite: 'CENTRE',
          deposePar: gerant.id,
        },
      })
    ).id;
  });
  afterAll(async () => {
    const u = [ids.siege, ids.ctrl, ids.ctrl2, ids.gerant].filter(Boolean) as string[];
    await db.journalActivite.deleteMany({ where: { utilisateurId: { in: u } } });
    await db.notification.deleteMany({ where: { utilisateurId: { in: u } } });
    await db.accesDocument.deleteMany({ where: { document: { centreId: ids.centre } } });
    await db.documentVersion.deleteMany({ where: { document: { centreId: ids.centre } } });
    await db.document.deleteMany({ where: { centreId: ids.centre } });
    await db.action.deleteMany({ where: { centreId: ids.centre } });
    await db.audit.deleteMany({ where: { centreId: ids.centre } });
    await db.etapeParcours.deleteMany({ where: { centreId: ids.centre } });
    await db.affectation.deleteMany({ where: { centreId: ids.centre } });
    await db.centre.deleteMany({ where: { id: ids.centre } });
    await db.referentiel.deleteMany({ where: { id: ids.ref } });
    await db.utilisateur.deleteMany({ where: { id: { in: u } } });
    await db.societe.deleteMany({ where: { id: ids.societe } });
    await db.region.deleteMany({ where: { id: ids.region } });
    await db.$disconnect();
  });

  const centreRef = () => ({ id: ids.centre!, regionId: ids.region!, type: 'FRANCHISE' as const });
  const entree = (date: string, controleurId = ctrl.id) => ({
    centreId: ids.centre!,
    type: 'PROGRAMME',
    dateAudit: date,
    controleurId,
  });
  let auditId = '';

  it('refuse la planification au gérant, à une date passée et à un non-contrôleur', async () => {
    await expect(planifierAudit(db, gerant, entree('2026-12-15'), auj)).rejects.toBeInstanceOf(
      ErreurAudit,
    );
    await expect(planifierAudit(db, siege, entree('2026-11-01'), auj)).rejects.toThrow(/passée/);
    await expect(planifierAudit(db, siege, entree('2026-12-15', siege.id), auj)).rejects.toThrow(
      /Contrôleur/,
    );
  });

  it('planifie un audit, notifie le centre et le contrôleur, refuse un second audit ouvert', async () => {
    const a = await planifierAudit(db, siege, entree('2026-12-02'), auj);
    auditId = a.id;
    expect(a.statut).toBe('PLANIFIE');
    expect(
      await db.notification.count({ where: { utilisateurId: gerant.id, type: 'AUDIT_PLANIFIE' } }),
    ).toBe(1);
    expect(
      await db.notification.count({ where: { utilisateurId: ctrl.id, type: 'AUDIT_PLANIFIE' } }),
    ).toBe(1);
    await expect(planifierAudit(db, siege, entree('2026-12-20'), auj)).rejects.toThrow(/déjà/);
  });

  it('n’ouvre pas avant la date, ni pour un autre contrôleur ; aucun accès aux fichiers avant l’ouverture', async () => {
    await expect(ouvrirAudit(db, ctrl, auditId, auj)).rejects.toThrow(/avant sa date/);
    await expect(
      ouvrirAudit(db, autreCtrl, auditId, new Date('2026-12-02T08:00:00Z')),
    ).rejects.toThrow(/introuvable/);
    expect(await listerDocuments(db, ctrl, centreRef())).toHaveLength(0);
  });

  it('ouvre l’audit : le contrôleur assigné lit les fichiers « Centre », pas un autre contrôleur', async () => {
    await ouvrirAudit(db, ctrl, auditId, new Date('2026-12-02T08:00:00Z'));
    expect((await db.audit.findUniqueOrThrow({ where: { id: auditId } })).statut).toBe('EN_COURS');
    expect(await listerDocuments(db, ctrl, centreRef())).toHaveLength(1);
    expect(await listerDocuments(db, autreCtrl, centreRef())).toHaveLength(0);
    expect(
      await db.notification.count({ where: { utilisateurId: gerant.id, type: 'AUDIT_OUVERT' } }),
    ).toBe(1);
  });

  it('pré-remplit les constats depuis le score, que le contrôleur confirme ou corrige', async () => {
    const vue = (await lireAudit(db, ctrl, auditId))!;
    const c = vue.constats.find((x) => x.pointAudit.engagementId === ids.eng)!;
    expect(c.statut).toBe('ECART');
    expect(c.preRempliPar).toBe("Score de l'engagement : 45 %");
    await expect(
      confirmerConstat(db, autreCtrl, auditId, c.pointAuditId, { statut: 'CONFORME' }),
    ).rejects.toBeInstanceOf(ErreurAudit);
    await expect(
      confirmerConstat(db, ctrl, auditId, c.pointAuditId, { statut: 'A_TRAITER' }),
    ).rejects.toThrow(/invalide/);
    await expect(
      confirmerConstat(db, ctrl, auditId, c.pointAuditId, {
        statut: 'ECART',
        tacheEcheance: '2026-12-12',
      }),
    ).rejects.toThrow(/Décrivez/);
    await confirmerConstat(db, ctrl, auditId, c.pointAuditId, {
      statut: 'A_SURVEILLER',
      tacheLibelle: 'Programmer les séances manquantes',
      tacheEcheance: '2026-12-12',
    });
    const apres = await db.constat.findUniqueOrThrow({ where: { id: c.id } });
    expect(apres.statut).toBe('A_SURVEILLER');
    expect(apres.confirmePar).toBe(ctrl.id);
    expect(apres.tacheEcheance?.toISOString().slice(0, 10)).toBe('2026-12-12');
    // La tâche devient une vraie action du centre (origine audit), une seule par constat.
    const action = await db.action.findUniqueOrThrow({ where: { constatId: c.id } });
    expect(action.origine).toBe('AUDIT');
    expect(action.auditId).toBe(auditId);
    expect(action.titre).toBe('Programmer les séances manquantes');
    await confirmerConstat(db, ctrl, auditId, c.pointAuditId, {
      statut: 'A_SURVEILLER',
      tacheLibelle: 'Programmer les séances manquantes avant noël',
      tacheEcheance: '2026-12-14',
    });
    expect(await db.action.count({ where: { constatId: c.id } })).toBe(1);
    await expect(
      confirmerConstat(db, ctrl, auditId, c.pointAuditId, {
        statut: 'ECART',
        tacheLibelle: 'x y z',
      }),
    ).rejects.toThrow(/échéance/);
  });

  it('montre les notes partagées au centre, jamais les notes privées', async () => {
    await ajouterNote(db, ctrl, auditId, {
      engagementId: ids.eng!,
      texte: 'À corriger',
      visibilite: 'PARTAGEE',
    });
    await ajouterNote(db, ctrl, auditId, {
      engagementId: ids.eng!,
      texte: 'Interne',
      visibilite: 'PRIVEE_QUALITE',
    });
    await expect(
      ajouterNote(db, gerant, auditId, {
        engagementId: ids.eng!,
        texte: 'x',
        visibilite: 'PARTAGEE',
      }),
    ).rejects.toBeInstanceOf(ErreurAudit);
    const centre = (await lireAudit(db, gerant, auditId))!;
    expect(centre.notes.map((n) => n.texte)).toEqual(['À corriger']);
    expect(centre.constats).toHaveLength(0);
    const qualite = (await lireAudit(db, siege, auditId))!;
    expect(qualite.notes.map((n) => n.texte).sort()).toEqual(['Interne', 'À corriger']);
  });

  it('clôture : l’accès se ferme, le centre est notifié, l’état final est définitif', async () => {
    await cloturerAudit(db, ctrl, auditId, new Date('2026-12-02T17:00:00Z'));
    expect(await listerDocuments(db, ctrl, centreRef())).toHaveLength(0);
    expect(
      await db.notification.count({ where: { utilisateurId: gerant.id, type: 'AUDIT_CLOTURE' } }),
    ).toBe(1);
    await expect(cloturerAudit(db, ctrl, auditId)).rejects.toThrow(/ne peut pas/);
  });

  it('fait avancer le parcours : audit sur site fait à la clôture, rapport à son rattachement', async () => {
    const etape = async (e: 'AUDIT_SUR_SITE' | 'RAPPORT') =>
      (
        await db.etapeParcours.findUnique({
          where: { centreId_etape: { centreId: ids.centre!, etape: e } },
        })
      )?.statut;
    expect(await etape('AUDIT_SUR_SITE')).toBe('FAIT');
    expect(await etape('RAPPORT')).toBeUndefined();
    await expect(rattacherRapport(db, gerant, auditId, ids.doc!)).rejects.toBeInstanceOf(
      ErreurAudit,
    );
    await expect(
      rattacherRapport(db, ctrl, auditId, '00000000-0000-7000-8000-000000000000'),
    ).rejects.toThrow(/Document introuvable/);
    await rattacherRapport(db, ctrl, auditId, ids.doc!, new Date('2026-12-03T09:00:00Z'));
    expect(await etape('RAPPORT')).toBe('FAIT');
    const a = await db.audit.findUniqueOrThrow({ where: { id: auditId } });
    expect(a.rapportDocumentId).toBe(ids.doc);
    expect((await db.document.findUniqueOrThrow({ where: { id: ids.doc! } })).type).toBe('RAPPORT');
  });

  it('laisse le contrôleur déposer directement le rapport, et personne d’autre', async () => {
    const deps: DepsDocuments = {
      db,
      stockage: new InMemoryStorageService(),
      antivirus: new AntivirusSimule(),
      environnement: 'test',
    };
    const fichier = { nomFichier: 'rapport.pdf', contenu: Buffer.from('%PDF-1.7 rapport') };
    await expect(deposerRapportAudit(deps, gerant, auditId, fichier)).rejects.toBeInstanceOf(
      ErreurAudit,
    );
    await expect(deposerRapportAudit(deps, autreCtrl, auditId, fichier)).rejects.toBeInstanceOf(
      ErreurAudit,
    );
    const r = await deposerRapportAudit(deps, ctrl, auditId, fichier);
    const a = await db.audit.findUniqueOrThrow({ where: { id: auditId } });
    expect(a.rapportDocumentId).toBe(r.documentId);
    const d = await db.document.findUniqueOrThrow({ where: { id: r.documentId } });
    expect(d.type).toBe('RAPPORT');
    expect(d.centreId).toBe(ids.centre);
  });

  it('annule un audit planifié, mais pas un audit clôturé', async () => {
    const b = await planifierAudit(db, siege, entree('2026-12-10'), auj);
    await annulerAudit(db, siege, b.id);
    expect((await db.audit.findUniqueOrThrow({ where: { id: b.id } })).statut).toBe('ANNULE');
    await expect(annulerAudit(db, siege, auditId)).rejects.toThrow(/ne peut pas/);
  });

  it('change le contrôleur d’un audit planifié, sans notification, et pas ailleurs', async () => {
    const b = await planifierAudit(db, siege, entree('2026-12-12'), auj);
    const avant = await db.notification.count({
      where: { utilisateurId: { in: [ctrl.id, autreCtrl.id] } },
    });
    await expect(changerControleurAudit(db, gerant, b.id, autreCtrl.id)).rejects.toBeInstanceOf(
      ErreurAudit,
    );
    await expect(changerControleurAudit(db, siege, b.id, siege.id)).rejects.toThrow(/Contrôleur/);
    await changerControleurAudit(db, siege, b.id, autreCtrl.id);
    expect((await db.audit.findUniqueOrThrow({ where: { id: b.id } })).controleurId).toBe(
      autreCtrl.id,
    );
    expect(
      await db.notification.count({ where: { utilisateurId: { in: [ctrl.id, autreCtrl.id] } } }),
    ).toBe(avant);
    const j = await db.journalActivite.findMany({
      where: { entiteId: b.id, action: 'audit.controleur_change' },
    });
    expect(j).toHaveLength(1);
    await annulerAudit(db, siege, b.id);
    await expect(changerControleurAudit(db, siege, b.id, ctrl.id)).rejects.toThrow(/planifié/);
    await expect(changerControleurAudit(db, siege, auditId, autreCtrl.id)).rejects.toThrow(
      /planifié/,
    );
  });

  it('journalise chaque changement d’état', async () => {
    const n = await db.journalActivite.count({
      where: {
        entite: 'Audit',
        entiteId: auditId,
        action: { in: ['audit.planifie', 'audit.statut'] },
      },
    });
    expect(n).toBe(3); // planifié, en cours, clôturé
  });
});
