import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import { ErreurVerification } from './regles';
import {
  annulerVerification,
  definirApplicabilite,
  enregistrerVerification,
  etatsCouples,
  historique,
  lireRegistre,
  reglerDureeValidite,
} from './service';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
const AUJOURDHUI = new Date('2026-06-15T10:00:00.000Z');
const jour = (d: Date | null | undefined) => d?.toISOString().slice(0, 10);

async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ErreurVerification) return e.code;
    throw e;
  }
  return 'AUCUNE_ERREUR';
}

describe('registre des vérifications en base', () => {
  const db = getDb();
  const s = Date.now();
  let regionId = '';
  let societeId = '';
  let centreId = '';
  let autreCentreId = '';
  let userId = '';
  let critereId = '';
  let eng1 = '';
  let eng2 = '';
  let eng3 = '';
  let engInactif = '';
  let referentielInactifId = '';
  let docOk = '';
  let docEch = '';
  let vOk = '';
  let vEch = '';
  let vRefuse = '';
  let vEchu = '';
  let vAutre = '';
  let siege: Acteur;
  let gerant: Acteur;
  let collab: Acteur;
  let collabAutre: Acteur;

  const nouveauDoc = async (
    cId: string,
    engId: string,
    extra: {
      statut?: 'VALIDE' | 'REFUSE';
      echeance?: Date;
      visibilite?: 'CENTRE' | 'PRIVE_QUALITE';
    } = {},
  ) => {
    const d = await db.document.create({
      data: {
        centreId: cId,
        engagementId: engId,
        titre: `Test-${s}-d`,
        deposePar: userId,
        ...extra,
      },
    });
    const v = await db.documentVersion.create({
      data: {
        documentId: d.id,
        numero: 1,
        nomFichier: 'a.pdf',
        typeMime: 'application/pdf',
        tailleOctets: 1,
        sha256: 'x',
        cleStockage: `test-${s}-${d.id}`,
        deposePar: userId,
      },
    });
    return { doc: d.id, version: v.id };
  };

  beforeAll(async () => {
    regionId = (await db.region.create({ data: { nom: `Test-${s}-r` } })).id;
    societeId = (await db.societe.create({ data: { nom: `Test-${s}-s`, type: 'FRANCHISEE' } })).id;
    const mk = async (n: string) =>
      (
        await db.centre.create({
          data: {
            nom: `Test-${s}-${n}`,
            ville: 'Metz',
            departement: '57',
            type: 'FRANCHISE',
            societeId,
            regionId,
          },
        })
      ).id;
    centreId = await mk('c');
    autreCentreId = await mk('a');
    userId = (
      await db.utilisateur.create({
        data: { email: `test-v-${s}@exemple.fr`, nom: 'V', prenom: 'V', motDePasseHash: 'x' },
      })
    ).id;
    const referentiel = await db.referentiel.create({
      data: {
        code: `Test-${s}`,
        revision: 'v',
        miseAJourLe: new Date('2026-01-01T00:00:00.000Z'),
        applicableDepuis: new Date('2026-01-01T00:00:00.000Z'),
        actif: true,
      },
    });
    const critere = await db.critere.create({
      data: { referentielId: referentiel.id, code: `T${s}`, libelle: `Test-${s}-cr`, ordre: 900 },
    });
    critereId = critere.id;
    const mkEng = async (ordre: number) =>
      (
        await db.engagement.create({
          data: { critereId, libelle: `Test-${s}-e${ordre}`, ordre },
        })
      ).id;
    eng1 = await mkEng(1);
    eng2 = await mkEng(2);
    eng3 = await mkEng(3);

    const refInactif = await db.referentiel.create({
      data: {
        code: `Test-${s}-i`,
        revision: 'v',
        miseAJourLe: new Date('2026-01-01T00:00:00.000Z'),
        applicableDepuis: new Date('2026-01-01T00:00:00.000Z'),
        actif: false,
      },
    });
    referentielInactifId = refInactif.id;
    const critereInactif = await db.critere.create({
      data: { referentielId: refInactif.id, code: `I${s}`, libelle: `Test-${s}-ci`, ordre: 901 },
    });
    engInactif = (
      await db.engagement.create({
        data: { critereId: critereInactif.id, libelle: `Test-${s}-ei`, ordre: 1 },
      })
    ).id;

    ({ doc: docOk, version: vOk } = await nouveauDoc(centreId, eng1, { statut: 'VALIDE' }));
    ({ doc: docEch, version: vEch } = await nouveauDoc(centreId, eng1, {
      statut: 'VALIDE',
      echeance: new Date('2026-09-15T00:00:00.000Z'),
    }));
    ({ version: vRefuse } = await nouveauDoc(centreId, eng1, { statut: 'REFUSE' }));
    ({ version: vEchu } = await nouveauDoc(centreId, eng1, {
      statut: 'VALIDE',
      echeance: new Date('2026-06-01T00:00:00.000Z'),
    }));
    ({ version: vAutre } = await nouveauDoc(centreId, eng2, { statut: 'VALIDE' }));

    siege = { id: userId, actif: true, roleGlobal: 'SIEGE_QUALITE', affectations: [] };
    gerant = { id: userId, actif: true, affectations: [{ centreId, role: 'GERANT' }] };
    collab = { id: userId, actif: true, affectations: [{ centreId, role: 'COLLABORATEUR' }] };
    collabAutre = {
      id: userId,
      actif: true,
      affectations: [{ centreId: autreCentreId, role: 'COLLABORATEUR' }],
    };
  });
  afterAll(async () => {
    const centres = [centreId, autreCentreId];
    await db.verification.deleteMany({ where: { centreId: { in: centres } } });
    await db.applicabiliteEngagement.deleteMany({ where: { centreId: { in: centres } } });
    await db.documentVersion.deleteMany({ where: { document: { centreId: { in: centres } } } });
    await db.document.deleteMany({ where: { centreId: { in: centres } } });
    await db.journalActivite.deleteMany({
      where: { OR: [{ entiteId: { in: centres } }, { utilisateurId: userId }] },
    });
    await db.engagement.deleteMany({ where: { critere: { referentielId: referentielInactifId } } });
    await db.critere.deleteMany({ where: { referentielId: referentielInactifId } });
    await db.referentiel.deleteMany({ where: { id: referentielInactifId } });
    await db.engagement.deleteMany({ where: { critereId } });
    const critere = await db.critere.findUnique({ where: { id: critereId } });
    await db.critere.deleteMany({ where: { id: critereId } });
    if (critere) await db.referentiel.deleteMany({ where: { id: critere.referentielId } });
    await db.centre.deleteMany({ where: { id: { in: centres } } });
    await db.utilisateur.deleteMany({ where: { id: userId } });
    await db.societe.deleteMany({ where: { id: societeId } });
    await db.region.deleteMany({ where: { id: regionId } });
    await db.$disconnect();
  });

  const ligne = async (engagementId: string, acteur: Acteur = siege) =>
    (await lireRegistre(db, acteur, { centreId, engagementId }, AUJOURDHUI))[0]!;

  it('un collaborateur enregistre avec preuve : à jour, échéance à 12 mois', async () => {
    const v = await enregistrerVerification(
      db,
      collab,
      { centreId, engagementId: eng1, verifieLe: '2026-06-10', documentVersionId: vOk },
      AUJOURDHUI,
    );
    expect(v.origineEcheance).toBe('DUREE_ENGAGEMENT');
    expect(jour(v.echeance)).toBe('2027-06-10');
    const l = await ligne(eng1, collab);
    expect(l.statut).toBe('A_JOUR');
    expect(l.derniere?.preuve).toEqual({
      lisible: true,
      documentId: docOk,
      version: 1,
      titre: `Test-${s}-d`,
      retiree: false,
    });
    expect(l.derniere?.verifiePar).toBe('V V');
  });

  it('l’échéance du document prime', async () => {
    const v = await enregistrerVerification(
      db,
      collab,
      { centreId, engagementId: eng1, verifieLe: '2026-06-12', documentVersionId: vEch },
      AUJOURDHUI,
    );
    expect(v.origineEcheance).toBe('DOCUMENT');
    expect(jour(v.echeance)).toBe('2026-09-15');
  });

  it('sans preuve : confirmation requise, puis sans preuve', async () => {
    const e = { centreId, engagementId: eng3, verifieLe: '2026-06-10' };
    expect(await code(enregistrerVerification(db, collab, e, AUJOURDHUI))).toBe(
      'CONFIRMATION_REQUISE',
    );
    await enregistrerVerification(db, collab, { ...e, confirmeSansPreuve: true }, AUJOURDHUI);
    expect((await ligne(eng3)).statut).toBe('SANS_PREUVE');
  });

  it('refuse une preuve refusée, échue ou d’un autre engagement', async () => {
    const base = { centreId, engagementId: eng1, verifieLe: '2026-06-10' };
    expect(
      await code(
        enregistrerVerification(db, collab, { ...base, documentVersionId: vRefuse }, AUJOURDHUI),
      ),
    ).toBe('PREUVE_INVALIDE');
    expect(
      await code(
        enregistrerVerification(db, collab, { ...base, documentVersionId: vEchu }, AUJOURDHUI),
      ),
    ).toBe('PREUVE_ECHUE');
    expect(
      await code(
        enregistrerVerification(db, collab, { ...base, documentVersionId: vAutre }, AUJOURDHUI),
      ),
    ).toBe('PREUVE_INVALIDE');
    expect(
      await code(
        enregistrerVerification(
          db,
          collab,
          { ...base, documentVersionId: '00000000-0000-7000-8000-000000000000' },
          AUJOURDHUI,
        ),
      ),
    ).toBe('PREUVE_INVALIDE');
  });

  it('refuse une date future ou trop ancienne', async () => {
    const base = { centreId, engagementId: eng1, confirmeSansPreuve: true };
    expect(
      await code(
        enregistrerVerification(db, collab, { ...base, verifieLe: '2026-06-16' }, AUJOURDHUI),
      ),
    ).toBe('DATE_FUTURE');
    expect(
      await code(
        enregistrerVerification(db, collab, { ...base, verifieLe: '2026-05-01' }, AUJOURDHUI),
      ),
    ).toBe('DATE_TROP_ANCIENNE');
  });

  it('droits : autre centre et annulation par un collaborateur interdits', async () => {
    const e = { centreId, engagementId: eng1, verifieLe: '2026-06-10', confirmeSansPreuve: true };
    expect(await code(enregistrerVerification(db, collabAutre, e, AUJOURDHUI))).toBe('INTERDIT');
    const v = await db.verification.findFirstOrThrow({ where: { centreId, engagementId: eng1 } });
    expect(await code(annulerVerification(db, collab, v.id, 'erreur'))).toBe('INTERDIT');
    expect(await code(annulerVerification(db, gerant, v.id, '  '))).toBe('MOTIF_REQUIS');
  });

  it('annuler l’unique vérification : jamais, historique conservé ; annuler deux fois est sans effet', async () => {
    const v = await db.verification.findFirstOrThrow({ where: { centreId, engagementId: eng3 } });
    await annulerVerification(db, gerant, v.id, 'saisie par erreur');
    await annulerVerification(db, gerant, v.id, 'saisie par erreur');
    expect((await ligne(eng3)).statut).toBe('JAMAIS');
    const h = await historique(db, gerant, centreId, eng3);
    expect(h).toHaveLength(1);
    expect(h[0]!.annuleeLe).not.toBeNull();
    expect(h[0]!.motifAnnulation).toBe('saisie par erreur');
    expect(
      await db.journalActivite.count({ where: { entiteId: v.id, action: 'verification.annulee' } }),
    ).toBe(1);
  });

  it('un document supprimé après coup ne change pas le statut mais est signalé retiré', async () => {
    await db.document.update({ where: { id: docOk }, data: { supprimeLe: new Date() } });
    // dernière vérification de eng1 = celle du 12/06 (document vEch) : on supprime aussi ce document
    expect((await ligne(eng1)).statut).toBe('A_JOUR');
    await db.document.update({ where: { id: docEch }, data: { supprimeLe: new Date() } });
    const l = await ligne(eng1);
    expect(l.statut).toBe('A_JOUR');
    expect(l.derniere?.preuve?.retiree).toBe(true);
    expect(
      await code(
        enregistrerVerification(
          db,
          collab,
          { centreId, engagementId: eng1, verifieLe: '2026-06-10', documentVersionId: vOk },
          AUJOURDHUI,
        ),
      ),
    ).toBe('PREUVE_INVALIDE');
  });

  it('applicabilité : le siège marque non applicable, puis l’enregistrement est refusé', async () => {
    expect(
      await code(
        definirApplicabilite(db, gerant, {
          centreId,
          engagementId: eng2,
          applicable: false,
          motif: 'x',
        }),
      ),
    ).toBe('INTERDIT');
    expect(
      await code(
        definirApplicabilite(db, siege, { centreId, engagementId: eng2, applicable: false }),
      ),
    ).toBe('MOTIF_REQUIS');
    await definirApplicabilite(db, siege, {
      centreId,
      engagementId: eng2,
      applicable: false,
      motif: 'Pas de salle de test',
    });
    expect((await ligne(eng2)).statut).toBe('NON_APPLICABLE');
    expect(
      await code(
        enregistrerVerification(
          db,
          collab,
          { centreId, engagementId: eng2, verifieLe: '2026-06-10', confirmeSansPreuve: true },
          AUJOURDHUI,
        ),
      ),
    ).toBe('NON_APPLICABLE');
    await definirApplicabilite(db, siege, { centreId, engagementId: eng2, applicable: true });
    expect((await ligne(eng2)).statut).toBe('JAMAIS');
  });

  it('durée de validité : droit siège, bornes 1..60, journal avant/après', async () => {
    expect(await code(reglerDureeValidite(db, gerant, eng1, 6))).toBe('INTERDIT');
    expect(await code(reglerDureeValidite(db, siege, eng1, 0))).toBe('DUREE_INVALIDE');
    expect(await code(reglerDureeValidite(db, siege, eng1, 61))).toBe('DUREE_INVALIDE');
    expect(await code(reglerDureeValidite(db, siege, eng1, 1.5))).toBe('DUREE_INVALIDE');
    await reglerDureeValidite(db, siege, eng1, 6);
    expect((await db.engagement.findUniqueOrThrow({ where: { id: eng1 } })).dureeValiditeMois).toBe(
      6,
    );
    const j = await db.journalActivite.findFirstOrThrow({
      where: { entiteId: eng1, action: 'verification.duree' },
    });
    expect(j.avant).toEqual({ dureeValiditeMois: 12 });
    expect(j.apres).toEqual({ dureeValiditeMois: 6 });
    await db.journalActivite.deleteMany({ where: { entiteId: eng1 } });
  });

  it('le registre a une ligne par engagement, et etatsCouples couvre les mêmes couples', async () => {
    const lignes = await lireRegistre(db, gerant, { centreId }, AUJOURDHUI);
    const n = await db.engagement.count({ where: { critere: { referentiel: { actif: true } } } });
    expect(lignes).toHaveLength(n);
    expect(await lireRegistre(db, collabAutre, { centreId }, AUJOURDHUI)).toEqual([]);
    const etats = await etatsCouples(db, [centreId], AUJOURDHUI);
    expect(etats).toHaveLength(n);
    const e1 = etats.find((e) => e.engagementId === eng1)!;
    expect(e1.statut).toBe('A_JOUR');
    expect(jour(e1.echeance)).toBe('2026-09-15');
    expect(await etatsCouples(db, [], AUJOURDHUI)).toEqual([]);
    expect(lignes.some((l) => l.engagement.id === engInactif)).toBe(false);
    expect(etats.some((e) => e.engagementId === engInactif)).toBe(false);
    expect(
      await lireRegistre(db, siege, { centreId, engagementId: engInactif }, AUJOURDHUI),
    ).toEqual([]);
  });

  it('centre inactif et engagement hors du référentiel actif : refusés', async () => {
    const e = { centreId, verifieLe: '2026-06-10', confirmeSansPreuve: true };
    expect(
      await code(
        enregistrerVerification(db, collab, { ...e, engagementId: engInactif }, AUJOURDHUI),
      ),
    ).toBe('INTERDIT');
    expect(
      await code(
        definirApplicabilite(db, siege, {
          centreId,
          engagementId: engInactif,
          applicable: false,
          motif: 'x',
        }),
      ),
    ).toBe('INTERDIT');
    expect(await code(reglerDureeValidite(db, siege, engInactif, 6))).toBe('INTERDIT');
    expect(
      (await db.engagement.findUniqueOrThrow({ where: { id: engInactif } })).dureeValiditeMois,
    ).toBe(12);
    await db.centre.update({ where: { id: centreId }, data: { actif: false } });
    try {
      expect(
        await code(enregistrerVerification(db, collab, { ...e, engagementId: eng3 }, AUJOURDHUI)),
      ).toBe('INTERDIT');
    } finally {
      await db.centre.update({ where: { id: centreId }, data: { actif: true } });
    }
  });

  it('preuve que l’acteur ne peut pas lire : refusée à la saisie, masquée au registre et à l’historique', async () => {
    const prive = await nouveauDoc(centreId, eng3, {
      statut: 'VALIDE',
      visibilite: 'PRIVE_QUALITE',
    });
    expect(
      await code(
        enregistrerVerification(
          db,
          collab,
          {
            centreId,
            engagementId: eng3,
            verifieLe: '2026-06-14',
            documentVersionId: prive.version,
          },
          AUJOURDHUI,
        ),
      ),
    ).toBe('PREUVE_INVALIDE');
    // Une vérification existante (saisie avant un changement de visibilité) pointe vers ce document.
    await db.verification.create({
      data: {
        centreId,
        engagementId: eng3,
        verifiePar: userId,
        verifieLe: new Date('2026-06-14T00:00:00.000Z'),
        echeance: new Date('2027-06-14T00:00:00.000Z'),
        origineEcheance: 'DUREE_ENGAGEMENT',
        documentVersionId: prive.version,
        sansPreuve: false,
      },
    });
    expect((await ligne(eng3, collab)).derniere?.preuve).toEqual({
      lisible: false,
      retiree: false,
    });
    expect((await ligne(eng3, siege)).derniere?.preuve).toEqual({
      lisible: true,
      documentId: prive.doc,
      version: 1,
      titre: `Test-${s}-d`,
      retiree: false,
    });
    const h = await historique(db, collab, centreId, eng3);
    expect(h[0]?.preuve).toEqual({ lisible: false, retiree: false });
    expect(JSON.stringify(h)).not.toContain(`Test-${s}-d`);
  });

  it('un identifiant qui n’est pas un UUID est refusé sans interroger la base', async () => {
    const e = { centreId: 'pas-un-uuid', engagementId: eng1, verifieLe: '2026-06-10' };
    expect(await code(enregistrerVerification(db, collab, e, AUJOURDHUI))).toBe('INTERDIT');
    expect(await code(lireRegistre(db, siege, { centreId: 'x' }, AUJOURDHUI))).toBe('INTERDIT');
    expect(await code(historique(db, siege, 'x', eng1))).toBe('INTERDIT');
    expect(await code(historique(db, siege, centreId, 'x'))).toBe('INTERDIT');
    expect(await code(annulerVerification(db, gerant, 'x', 'm'))).toBe('INTERDIT');
  });

  it('chaque écriture est journalisée', async () => {
    const actions = await db.journalActivite.groupBy({
      by: ['action'],
      where: { utilisateurId: userId, action: { startsWith: 'verification.' } },
      _count: true,
    });
    const n = Object.fromEntries(actions.map((a) => [a.action, a._count]));
    expect(n['verification.enregistree']).toBe(3);
    expect(n['verification.annulee']).toBe(1);
    expect(n['verification.applicabilite']).toBe(2);
  });

  // En dernier : ajoute une écriture au journal que les tests précédents comptent.
  it('droits : le siège peut enregistrer une vérification, pas l’annuler', async () => {
    const engSiege = (
      await db.engagement.create({ data: { critereId, libelle: `Test-${s}-e-siege`, ordre: 50 } })
    ).id;
    const v = await enregistrerVerification(
      db,
      siege,
      { centreId, engagementId: engSiege, verifieLe: '2026-06-10', confirmeSansPreuve: true },
      AUJOURDHUI,
    );
    expect(v.verifiePar).toBe(siege.id);
    expect(await code(annulerVerification(db, siege, v.id, 'erreur'))).toBe('INTERDIT');
  });
});
