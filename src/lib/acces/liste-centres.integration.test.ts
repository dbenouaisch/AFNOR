import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import { listerCentresFiltres } from './liste-centres';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('liste des centres en base', () => {
  const db = getDb();
  const p = `Liste-${Date.now()}`;
  const ids: Record<string, string> = {};
  const base = { id: 'u', actif: true, affectations: [] as Acteur['affectations'] };

  beforeAll(async () => {
    const societe = await db.societe.create({ data: { nom: `${p}-soc`, type: 'FRANCHISEE' } });
    const r1 = await db.region.create({ data: { nom: `${p}-r1` } });
    const r2 = await db.region.create({ data: { nom: `${p}-r2` } });
    const mk = async (
      cle: string,
      ville: string,
      type: 'FRANCHISE' | 'SUCCURSALE',
      regionId: string,
      actif = true,
    ) => {
      const c = await db.centre.create({
        data: {
          nom: `${p}-${cle}`,
          ville,
          departement: '42',
          type,
          societeId: societe.id,
          regionId,
          actif,
        },
      });
      ids[cle] = c.id;
    };
    await mk('franchise-r1', 'Rennes', 'FRANCHISE', r1.id);
    await mk('succursale-r1', 'Brest', 'SUCCURSALE', r1.id);
    await mk('succursale-r2', 'Lyon', 'SUCCURSALE', r2.id);
    await mk('ferme', 'Rennes', 'SUCCURSALE', r1.id, false);
    ids.r1 = r1.id;
    ids.r2 = r2.id;
  });

  afterAll(async () => {
    await db.centre.deleteMany({ where: { nom: { startsWith: p } } });
    await db.societe.deleteMany({ where: { nom: { startsWith: p } } });
    await db.region.deleteMany({ where: { nom: { startsWith: p } } });
    await db.$disconnect();
  });

  const noms = async (a: Acteur, f = {}) =>
    (await listerCentresFiltres(db, a, 'FICHE_CENTRE', f))
      .map((c) => c.nom)
      .filter((n) => n.startsWith(p))
      .map((n) => n.slice(p.length + 1))
      .sort();

  it('le siège voit tous les centres actifs et filtre par type, région et recherche', async () => {
    const siege: Acteur = { ...base, roleGlobal: 'SIEGE_QUALITE' };
    expect(await noms(siege)).toEqual(['franchise-r1', 'succursale-r1', 'succursale-r2']);
    expect(await noms(siege, { type: 'SUCCURSALE' })).toEqual(['succursale-r1', 'succursale-r2']);
    expect(await noms(siege, { regionId: ids.r2 })).toEqual(['succursale-r2']);
    expect(await noms(siege, { recherche: 'rennes' })).toEqual(['franchise-r1']);
  });

  it('le directeur régional ne voit que les succursales de sa région, même en filtrant ailleurs', async () => {
    const dr: Acteur = { ...base, roleGlobal: 'DIRECTEUR_REGIONAL', regionId: ids.r1 };
    expect(await noms(dr)).toEqual(['succursale-r1']);
    expect(await noms(dr, { regionId: ids.r2 })).toEqual([]);
  });

  it('un gérant n’a aucun droit sur cette liste', async () => {
    const gerant: Acteur = {
      ...base,
      affectations: [{ centreId: ids['franchise-r1']!, role: 'GERANT' }],
    };
    expect(await noms(gerant)).toEqual([]);
  });
});
