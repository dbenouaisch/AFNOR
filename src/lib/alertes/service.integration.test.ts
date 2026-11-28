import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import { evaluerAlertes } from './service';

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
});
