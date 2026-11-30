import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { creerCentre } from '../administration/service';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import { DEPARTEMENTS, REGIONS } from './geographie';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('référentiel géographique en base', () => {
  const db = getDb();
  const s = Date.now();
  let admin: Acteur;
  let societeId = '';

  beforeAll(async () => {
    const u = await db.utilisateur.create({
      data: {
        email: `test-geo-${s}@exemple.fr`,
        nom: 'A',
        prenom: 'A',
        motDePasseHash: 'x',
        roleGlobal: 'ADMIN',
      },
    });
    admin = { id: u.id, actif: true, roleGlobal: 'ADMIN', affectations: [] };
    societeId = (await db.societe.create({ data: { nom: `Test-${s}-s`, type: 'FRANCHISEE' } })).id;
  });

  afterAll(async () => {
    await db.centre.deleteMany({ where: { nom: { startsWith: `Test-${s}` } } });
    await db.societe.deleteMany({ where: { id: societeId } });
    await db.journalActivite.deleteMany({ where: { utilisateurId: admin.id } });
    await db.utilisateur.deleteMany({ where: { id: admin.id } });
    await db.$disconnect();
  });

  it('la base contient exactement les régions et départements officiels, bien rattachés', async () => {
    const regions = await db.region.findMany({ where: { code: { not: null } } });
    expect(regions.map((r) => [r.code, r.nom]).sort()).toEqual(
      REGIONS.map((r) => [r.code, r.nom]).sort(),
    );
    const codeRegion = new Map(regions.map((r) => [r.id, r.code]));
    const deps = await db.departement.findMany();
    expect(deps.map((d) => [d.code, d.nom, codeRegion.get(d.regionId)]).sort()).toEqual(
      DEPARTEMENTS.map((d) => [d.code, d.nom, d.region]).sort(),
    );
  });

  it('un centre sans région prend celle de son département ; 99 donne « Hors France »', async () => {
    const lyon = await creerCentre(db, admin, {
      nom: `Test-${s}-lyon`,
      ville: 'Lyon',
      departement: '69',
      type: 'FRANCHISE',
      societeId,
    });
    const ara = await db.region.findUniqueOrThrow({ where: { code: '84' } });
    expect(lyon.regionId).toBe(ara.id);
    const geneve = await creerCentre(db, admin, {
      nom: `Test-${s}-geneve`,
      ville: 'Genève',
      departement: '99',
      type: 'FRANCHISE',
      societeId,
    });
    const hf = await db.region.findUniqueOrThrow({ where: { code: '99' } });
    expect(geneve.regionId).toBe(hf.id);
  });

  it('refuse un département inconnu', async () => {
    await expect(
      creerCentre(db, admin, {
        nom: `Test-${s}-x`,
        ville: 'X',
        departement: '96',
        type: 'FRANCHISE',
        societeId,
      }),
    ).rejects.toMatchObject({ code: 'INTROUVABLE' });
  });
});
