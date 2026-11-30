import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import { evaluerAlertesVerifications } from './alertes';
import { annulerVerification, definirApplicabilite, enregistrerVerification } from './service';

// Nécessite une base PostgreSQL migrée (INTEGRATION=1).
const VERIF = new Date('2026-06-15T10:00:00.000Z');
const J_MOINS_20 = new Date('2027-05-21T02:00:00.000Z'); // échéance 2027-06-10
const ECHU = new Date('2027-06-20T02:00:00.000Z');

describe('alertes d’échéance des vérifications', () => {
  const db = getDb();
  const s = Date.now();
  let regionId = '';
  let societeId = '';
  let centreId = '';
  let critereId = '';
  let referentielId = '';
  let engagementId = '';
  let gerantId = '';
  let referentId = '';
  let siegeId = '';
  let siege: Acteur;
  let gerant: Acteur;
  const portee = () => ({ centreIds: [centreId] });
  const alertes = () =>
    db.alerte.findMany({ where: { centreId, famille: 'VERIFICATION', engagementId } });
  const notifs = (utilisateurId: string, type: 'VERIFICATION_ECHEANCE' | 'VERIFICATION_ECHUE') =>
    db.notification.findMany({ where: { utilisateurId, type } });

  beforeAll(async () => {
    regionId = (await db.region.create({ data: { nom: `Test-${s}-r` } })).id;
    societeId = (await db.societe.create({ data: { nom: `Test-${s}-s`, type: 'FRANCHISEE' } })).id;
    centreId = (
      await db.centre.create({
        data: {
          nom: `Test-${s}-c`,
          ville: 'Metz',
          departement: '57',
          type: 'FRANCHISE',
          societeId,
          regionId,
        },
      })
    ).id;
    const user = async (n: string, roleGlobal?: 'SIEGE_QUALITE' | 'REFERENT_QUALITE') =>
      (
        await db.utilisateur.create({
          data: {
            email: `test-va-${n}-${s}@exemple.fr`,
            nom: n,
            prenom: n,
            motDePasseHash: 'x',
            ...(roleGlobal ? { roleGlobal } : {}),
          },
        })
      ).id;
    gerantId = await user('g');
    referentId = await user('r', 'REFERENT_QUALITE');
    siegeId = await user('s', 'SIEGE_QUALITE');
    await db.affectation.create({ data: { utilisateurId: gerantId, centreId, role: 'GERANT' } });
    const referentiel = await db.referentiel.create({
      data: {
        code: `Test-${s}`,
        revision: 'v',
        miseAJourLe: new Date('2026-01-01T00:00:00.000Z'),
        applicableDepuis: new Date('2026-01-01T00:00:00.000Z'),
        actif: true,
      },
    });
    referentielId = referentiel.id;
    critereId = (
      await db.critere.create({
        data: { referentielId, code: `T${s}`, libelle: `Test-${s}-cr`, ordre: 900 },
      })
    ).id;
    engagementId = (
      await db.engagement.create({ data: { critereId, libelle: `Test-${s}-e`, ordre: 1 } })
    ).id;
    siege = { id: siegeId, actif: true, roleGlobal: 'SIEGE_QUALITE', affectations: [] };
    gerant = { id: gerantId, actif: true, affectations: [{ centreId, role: 'GERANT' }] };
    await enregistrerVerification(
      db,
      gerant,
      { centreId, engagementId, verifieLe: '2026-06-10', confirmeSansPreuve: true },
      VERIF,
    );
  });

  afterAll(async () => {
    await db.notification.deleteMany({ where: { lien: `/controles/${centreId}/${engagementId}` } });
    await db.alerte.deleteMany({ where: { centreId } });
    await db.verification.deleteMany({ where: { centreId } });
    await db.applicabiliteEngagement.deleteMany({ where: { centreId } });
    await db.journalActivite.deleteMany({
      where: {
        OR: [
          { entiteId: centreId },
          { utilisateurId: { in: [gerantId, referentId, siegeId] } },
          { entite: 'Alerte' },
        ],
      },
    });
    await db.engagement.deleteMany({ where: { critereId } });
    await db.critere.deleteMany({ where: { id: critereId } });
    await db.referentiel.deleteMany({ where: { id: referentielId } });
    await db.centre.deleteMany({ where: { id: centreId } });
    await db.utilisateur.deleteMany({ where: { id: { in: [gerantId, referentId, siegeId] } } });
    await db.societe.deleteMany({ where: { id: societeId } });
    await db.region.deleteMany({ where: { id: regionId } });
    await db.$disconnect();
  });

  it('J-20 : une alerte ALERTE et une notification aux responsables, pas au siège', async () => {
    const bilan = await evaluerAlertesVerifications(db, J_MOINS_20, portee());
    expect(bilan).toEqual({ ouvertes: 1, escaladees: 0, resolues: 0 });
    const a = await alertes();
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ niveau: 'ALERTE', statut: 'OUVERTE' });
    const n = await notifs(gerantId, 'VERIFICATION_ECHEANCE');
    expect(n).toHaveLength(1);
    expect(n[0]!.lien).toBe(`/controles/${centreId}/${engagementId}`);
    expect(n[0]!.message).toBe(`« Test-${s}-e » arrive à échéance le 10/06/2027.`);
    expect(await notifs(siegeId, 'VERIFICATION_ECHEANCE')).toHaveLength(0);
    expect(await notifs(referentId, 'VERIFICATION_ECHEANCE')).toHaveLength(0);
  });

  it('rejouer le même jour : ni alerte ni notification de plus', async () => {
    const bilan = await evaluerAlertesVerifications(db, J_MOINS_20, portee());
    expect(bilan).toEqual({ ouvertes: 0, escaladees: 0, resolues: 0 });
    expect(await alertes()).toHaveLength(1);
    expect(await notifs(gerantId, 'VERIFICATION_ECHEANCE')).toHaveLength(1);
  });

  it('échéance dépassée : la même alerte passe en ESCALADE, siège et référent prévenus', async () => {
    const avant = (await alertes())[0]!;
    const bilan = await evaluerAlertesVerifications(db, ECHU, portee());
    expect(bilan).toEqual({ ouvertes: 0, escaladees: 1, resolues: 0 });
    const a = await alertes();
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ id: avant.id, niveau: 'ESCALADE', statut: 'OUVERTE' });
    for (const id of [gerantId, referentId, siegeId]) {
      const n = await notifs(id, 'VERIFICATION_ECHUE');
      expect(n).toHaveLength(1);
      expect(n[0]!.message).toBe(`« Test-${s}-e » n'est plus vérifié depuis le 10/06/2027.`);
    }
    await evaluerAlertesVerifications(db, ECHU, portee());
    expect(await notifs(siegeId, 'VERIFICATION_ECHUE')).toHaveLength(1);
  });

  it('nouvelle vérification : l’alerte est résolue', async () => {
    await enregistrerVerification(
      db,
      gerant,
      { centreId, engagementId, verifieLe: '2027-06-20', confirmeSansPreuve: true },
      ECHU,
    );
    const bilan = await evaluerAlertesVerifications(db, ECHU, portee());
    expect(bilan).toEqual({ ouvertes: 0, escaladees: 0, resolues: 1 });
    const a = await alertes();
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ statut: 'RESOLUE' });
    expect(a[0]!.resolueLe).not.toBeNull();
  });

  it('couple passé non applicable : l’alerte ouverte est résolue [RF 4]', async () => {
    // Nouvelle échéance : 2028-06-20 ; à J-20 le couple est de nouveau « bientôt », une alerte se rouvre.
    const jour = new Date('2028-05-31T02:00:00.000Z');
    expect(await evaluerAlertesVerifications(db, jour, portee())).toEqual({
      ouvertes: 1,
      escaladees: 0,
      resolues: 0,
    });
    await definirApplicabilite(db, siege, {
      centreId,
      engagementId,
      applicable: false,
      motif: 'Équipement retiré',
    });
    expect(await evaluerAlertesVerifications(db, jour, portee())).toEqual({
      ouvertes: 0,
      escaladees: 0,
      resolues: 1,
    });
    const ouvertes = (await alertes()).filter((x) => x.statut === 'OUVERTE');
    expect(ouvertes).toHaveLength(0);
  });

  it('couple redevenu JAMAIS (vérification annulée) : l’alerte ouverte reste intacte', async () => {
    const jour = new Date('2028-05-31T02:00:00.000Z');
    await definirApplicabilite(db, siege, { centreId, engagementId, applicable: true });
    await evaluerAlertesVerifications(db, jour, portee());
    const avant = (await alertes()).filter((x) => x.statut === 'OUVERTE');
    expect(avant).toHaveLength(1);
    expect(avant[0]!.niveau).toBe('ALERTE');
    const actives = await db.verification.findMany({ where: { centreId, annuleeLe: null } });
    for (const v of actives) await annulerVerification(db, gerant, v.id, 'Saisie erronée');
    const nbNotifs = await db.notification.count({
      where: { lien: `/controles/${centreId}/${engagementId}` },
    });
    expect(await evaluerAlertesVerifications(db, jour, portee())).toEqual({
      ouvertes: 0,
      escaladees: 0,
      resolues: 0,
    });
    const apres = (await alertes()).filter((x) => x.statut === 'OUVERTE');
    expect(apres).toHaveLength(1);
    expect(apres[0]).toMatchObject({ id: avant[0]!.id, niveau: 'ALERTE', resolueLe: null });
    expect(
      await db.notification.count({ where: { lien: `/controles/${centreId}/${engagementId}` } }),
    ).toBe(nbNotifs);
  });
});
