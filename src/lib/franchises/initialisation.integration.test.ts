import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import { initialiserPossessions } from './initialisation';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('initialisation des possessions depuis les gérants existants', () => {
  const db = getDb();
  const s = Date.now();
  const mail = (n: string) => `test-ini-${n}-${s}@exemple.fr`;
  const le = new Date('2026-11-30T00:00:00Z');
  const c: Record<string, string> = {};
  const u: Record<string, string> = {};
  let regionId = '';
  let societeId = '';

  beforeAll(async () => {
    regionId = (await db.region.create({ data: { nom: `Test-${s}-r` } })).id;
    societeId = (await db.societe.create({ data: { nom: `Test-${s}-s`, type: 'FRANCHISEE' } })).id;
    for (const [k, type] of [
      ['un', 'FRANCHISE'],
      ['zero', 'FRANCHISE'],
      ['deux', 'FRANCHISE'],
      ['suc', 'SUCCURSALE'],
    ] as const) {
      c[k] = (
        await db.centre.create({
          data: {
            nom: `Test-${s}-${k}`,
            ville: 'Lyon',
            departement: '69',
            type,
            societeId,
            regionId,
          },
        })
      ).id;
    }
    for (const n of ['g1', 'g2', 'g3', 'g4']) {
      u[n] = (
        await db.utilisateur.create({
          data: { email: mail(n), nom: n, prenom: n, motDePasseHash: 'x' },
        })
      ).id;
    }
    await db.affectation.createMany({
      data: [
        { utilisateurId: u.g1!, centreId: c.un!, role: 'GERANT' },
        { utilisateurId: u.g2!, centreId: c.deux!, role: 'GERANT' },
        { utilisateurId: u.g3!, centreId: c.deux!, role: 'GERANT' },
        { utilisateurId: u.g4!, centreId: c.suc!, role: 'GERANT' },
      ],
    });
  });

  afterAll(async () => {
    const ids = Object.values(u);
    await db.franchise.deleteMany({ where: { utilisateurId: { in: ids } } });
    await db.affectation.deleteMany({ where: { utilisateurId: { in: ids } } });
    await db.utilisateur.deleteMany({ where: { id: { in: ids } } });
    await db.centre.deleteMany({ where: { id: { in: Object.values(c) } } });
    await db.societe.deleteMany({ where: { id: societeId } });
    await db.region.deleteMany({ where: { id: regionId } });
    await db.$disconnect();
  });

  it('un centre FRANCHISE avec un seul gérant devient sa possession', async () => {
    await initialiserPossessions(db, le);
    const p = await db.possession.findFirstOrThrow({
      where: { centreId: c.un!, fin: null },
      include: { franchise: true },
    });
    expect(p.franchise.utilisateurId).toBe(u.g1);
    expect(p.franchise.telephone).toBeNull();
    expect(p.debut.toISOString().slice(0, 10)).toBe('2026-11-30');
  });

  it('zéro ou deux gérants : pas de possession', async () => {
    expect(await db.possession.count({ where: { centreId: { in: [c.zero!, c.deux!] } } })).toBe(0);
  });

  it('une succursale est ignorée', async () => {
    expect(await db.possession.count({ where: { centreId: c.suc! } })).toBe(0);
    expect(await db.franchise.count({ where: { utilisateurId: u.g4! } })).toBe(0);
  });

  it('relancée, ne crée rien de plus', async () => {
    const r = await initialiserPossessions(db, le);
    expect(r.crees).toBe(0);
    expect(await db.possession.count({ where: { centreId: c.un! } })).toBe(1);
  });
});
