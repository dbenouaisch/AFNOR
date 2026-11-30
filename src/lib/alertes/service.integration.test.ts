import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import { accueilReseau } from '../scores/accueil';
import { evaluerAlertes, listerAlertesOuvertes } from './service';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('alertes de score en base', () => {
  const db = getDb();
  const s = Date.now();
  const ids: Record<string, string> = {};
  const J0 = new Date('2027-03-01T00:00:00Z');
  const jourMoins = (n: number) => new Date(J0.getTime() - n * 86_400_000);

  async function user(cle: string, role?: 'SIEGE_QUALITE' | 'REFERENT_QUALITE') {
    ids[cle] = (
      await db.utilisateur.create({
        data: {
          email: `test-al-${cle}-${s}@exemple.fr`,
          nom: 'A',
          prenom: 'A',
          motDePasseHash: 'x',
          roleGlobal: role,
        },
      })
    ).id;
  }
  async function scores(jours: number, pct: number) {
    await db.score.deleteMany({ where: { centreId: ids.centre } });
    await db.score.createMany({
      data: Array.from({ length: jours }, (_, i) => ({
        centreId: ids.centre!,
        engagementId: ids.eng!,
        jour: jourMoins(jours - 1 - i),
        valeurPct: pct,
      })),
    });
  }
  const alertes = () => db.alerte.findMany({ where: { centreId: ids.centre, famille: 'SCORE' } });
  const notifs = (u: string, type: 'ALERTE_SCORE' | 'ALERTE_ESCALADE') =>
    db.notification.count({ where: { utilisateurId: ids[u], type } });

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
    await user('siege', 'SIEGE_QUALITE');
    await user('referent', 'REFERENT_QUALITE');
    await user('gerant');
    await db.affectation.create({
      data: { utilisateurId: ids.gerant!, centreId: ids.centre!, role: 'GERANT' },
    });
    const ref = await db.referentiel.create({
      data: {
        code: `TEST-AL-${s}`,
        revision: '1',
        miseAJourLe: new Date('2026-01-01'),
        applicableDepuis: new Date('2026-01-01'),
        actif: false,
        criteres: {
          create: {
            code: 'C',
            libelle: 'Critère',
            ordre: 99,
            engagements: { create: [{ libelle: 'Eng alerte', ordre: 1 }] },
          },
        },
      },
      include: { criteres: { include: { engagements: true } } },
    });
    ids.ref = ref.id;
    ids.eng = ref.criteres[0]!.engagements[0]!.id;
  });
  afterAll(async () => {
    const u = ['siege', 'referent', 'gerant'].map((k) => ids[k]!);
    await db.journalActivite
      .deleteMany({ where: { utilisateurId: null, entite: 'Alerte' } })
      .catch(() => {});
    await db.notification.deleteMany({ where: { utilisateurId: { in: u } } });
    const auditsCentre = await db.audit.findMany({
      where: { centreId: ids.centre },
      select: { id: true, controleurId: true },
    });
    await db.notification.deleteMany({
      where: { lien: { in: auditsCentre.map((a) => `/audits/${a.id}`) } },
    });
    await db.journalActivite
      .deleteMany({ where: { entiteId: { in: auditsCentre.map((a) => a.id) } } })
      .catch(() => {});
    await db.document.deleteMany({ where: { centreId: ids.centre } });
    if (ids.regleCreee) await db.regle.deleteMany({ where: { id: ids.regleCreee } });
    await db.action.deleteMany({ where: { centreId: ids.centre } });
    await db.alerte.deleteMany({ where: { centreId: ids.centre } });
    await db.score.deleteMany({ where: { centreId: ids.centre } });
    await db.import.deleteMany({ where: { centreId: ids.centre } });
    await db.audit.deleteMany({ where: { centreId: ids.centre } });
    await db.affectation.deleteMany({ where: { centreId: ids.centre } });
    await db.centre.deleteMany({ where: { id: ids.centre } });
    await db.referentiel.deleteMany({ where: { id: ids.ref } });
    await db.utilisateur.deleteMany({ where: { id: { in: u } } });
    await db.societe.deleteMany({ where: { id: ids.societe } });
    await db.region.deleteMany({ where: { id: ids.region } });
    await db.$disconnect();
  });
  const evaluer = (j = J0) => evaluerAlertes(db, j, { centreIds: [ids.centre!] });

  it('ne fait rien au-dessus de 90 %', async () => {
    await scores(30, 95);
    await evaluer();
    expect(await alertes()).toHaveLength(0);
  });

  it('ouvre une Information sous 90 % et prévient le centre, une seule fois', async () => {
    await scores(3, 85);
    await evaluer();
    await evaluer();
    const a = await alertes();
    expect(a).toHaveLength(1);
    expect(a[0]!.niveau).toBe('INFORMATION');
    expect(await notifs('gerant', 'ALERTE_SCORE')).toBe(1);
  });

  it('monte à Alerte après 14 jours sous 80 % : une action est créée, référent et centre prévenus', async () => {
    await scores(14, 75);
    await evaluer();
    expect((await alertes())[0]!.niveau).toBe('ALERTE');
    const actions = await db.action.findMany({
      where: { centreId: ids.centre, origine: 'ALERTE' },
    });
    expect(actions).toHaveLength(1);
    expect(await notifs('referent', 'ALERTE_SCORE')).toBe(1);
    await evaluer();
    expect(await db.action.count({ where: { centreId: ids.centre, origine: 'ALERTE' } })).toBe(1);
  });

  it('monte à Escalade après 28 jours sous 70 % : le siège est alerté', async () => {
    await scores(28, 60);
    await evaluer();
    expect((await alertes())[0]!.niveau).toBe('ESCALADE');
    expect(await notifs('siege', 'ALERTE_ESCALADE')).toBe(1);
  });

  it('rétrograde en Alerte quand le score remonte, sans renotifier', async () => {
    await scores(28, 75);
    await evaluer();
    expect((await alertes())[0]!.niveau).toBe('ALERTE');
    expect(await notifs('siege', 'ALERTE_ESCALADE')).toBe(1);
  });

  it('ne résout une Escalade que par un audit ciblé clôturé ; une alerte plus faible se résout au score rétabli', async () => {
    await scores(28, 60);
    await evaluer();
    expect((await alertes())[0]!.niveau).toBe('ESCALADE');
    await scores(28, 95);
    await evaluer();
    expect((await alertes())[0]!.statut).toBe('OUVERTE');
    await db.audit.create({
      data: {
        centreId: ids.centre!,
        type: 'CIBLE',
        dateAudit: J0,
        controleurId: ids.siege!,
        statut: 'CLOTURE',
        clotureLe: new Date(J0.getTime() + 3600_000),
        creePar: ids.siege!,
      },
    });
    await evaluer(new Date(J0.getTime() + 86_400_000));
    expect((await alertes())[0]!.statut).toBe('RESOLUE');
  });

  it('ouvre une relance technique pour un export manquant et la résout à sa réception', async () => {
    await db.import.create({
      data: { source: 'COSIUM', centreId: ids.centre!, periode: J0, statut: 'MANQUANT' },
    });
    await evaluer();
    const t = () => db.alerte.findMany({ where: { centreId: ids.centre, famille: 'TECHNIQUE' } });
    expect((await t())[0]!.niveau).toBe('RELANCE_TECHNIQUE');
    await evaluer();
    expect(await t()).toHaveLength(1);
    await db.import.deleteMany({ where: { centreId: ids.centre } });
    await evaluer();
    expect((await t())[0]!.statut).toBe('RESOLUE');
  });

  it('planifie automatiquement un audit ciblé à l’escalade quand un contrôleur existe', async () => {
    await db.audit.deleteMany({ where: { centreId: ids.centre } });
    await db.alerte.deleteMany({ where: { centreId: ids.centre } });
    await scores(28, 60);
    await evaluer();
    const audits = await db.audit.findMany({ where: { centreId: ids.centre } });
    const controleurs = await db.utilisateur.count({
      where: { roleGlobal: 'CONTROLEUR', actif: true },
    });
    expect(audits).toHaveLength(controleurs > 0 ? 1 : 0);
    if (audits[0]) {
      expect(audits[0].type).toBe('CIBLE');
      expect(audits[0].statut).toBe('PLANIFIE');
      expect(audits[0].dateAudit.getTime()).toBe(J0.getTime() + 21 * 86_400_000);
    }
    // Idempotent : aucune seconde planification.
    await evaluer();
    expect(await db.audit.count({ where: { centreId: ids.centre } })).toBe(audits.length);
  });

  it('un certificat d’étalonnage échu déclenche l’escalade malgré de bons scores', async () => {
    await db.audit.deleteMany({ where: { centreId: ids.centre } });
    await db.alerte.deleteMany({ where: { centreId: ids.centre } });
    await scores(28, 95);
    let regle = await db.regle.findUnique({ where: { code: 'ETALONNAGE' } });
    if (!regle) {
      regle = await db.regle.create({
        data: {
          code: 'ETALONNAGE',
          engagementId: ids.eng!,
          libelle: 'Étalonnage',
          source: 'DECLARATIF',
          donneeUtilisee: 'Certificat',
          seuil: 100,
          unite: 'POURCENT',
        },
      });
      ids.regleCreee = regle.id;
    }
    const doc = await db.document.create({
      data: {
        centreId: ids.centre!,
        titre: 'Certificat',
        engagementId: regle.engagementId,
        statut: 'VALIDE',
        echeance: new Date(J0.getTime() - 10 * 86_400_000),
        deposePar: ids.gerant!,
      },
    });
    await evaluer();
    const e = await db.alerte.findMany({
      where: { centreId: ids.centre, engagementId: regle.engagementId, famille: 'SCORE' },
    });
    expect(e).toHaveLength(1);
    expect(e[0]!.niveau).toBe('ESCALADE');
    // Certificat renouvelé : le certificat récent masque l'ancien (l'escalade, elle, attend l'audit).
    await db.document.create({
      data: {
        centreId: ids.centre!,
        titre: 'Certificat 2',
        engagementId: regle.engagementId,
        statut: 'VALIDE',
        echeance: new Date(J0.getTime() + 300 * 86_400_000),
        deposePar: ids.gerant!,
      },
    });
    const { etalonnagesEchus } = await import('./service');
    expect((await etalonnagesEchus(db, J0, [ids.centre!])).size).toBe(0);
    expect(doc.id).toBeTruthy();
  });

  it('les alertes de vérification restent hors des écrans d’alertes de score et des compteurs de l’accueil', async () => {
    const siege = {
      id: ids.siege!,
      actif: true,
      roleGlobal: 'SIEGE_QUALITE' as const,
      affectations: [],
    };
    const avant = (await accueilReseau(db, siege)).alertes;
    const ouvertesAvant = await listerAlertesOuvertes(db, [ids.centre!]);
    const verif = await db.alerte.create({
      data: {
        centreId: ids.centre!,
        engagementId: ids.eng!,
        famille: 'VERIFICATION',
        niveau: 'ESCALADE',
      },
    });
    const ouvertes = await listerAlertesOuvertes(db, [ids.centre!]);
    expect(ouvertes.map((a) => a.id)).not.toContain(verif.id);
    expect(ouvertes).toHaveLength(ouvertesAvant.length);
    expect(ouvertes.every((a) => a.famille !== 'VERIFICATION')).toBe(true);
    expect((await accueilReseau(db, siege)).alertes).toEqual(avant);
    await db.alerte.delete({ where: { id: verif.id } });
  });
});
