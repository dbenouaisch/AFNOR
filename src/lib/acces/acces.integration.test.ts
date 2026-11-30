import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import { listerCentres, trouverCentre } from './centres';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('accès aux centres filtré par les droits', () => {
  const db = getDb();
  const marque = `acces-${Date.now()}`;
  let ids: Record<string, string> = {};
  let regionA = '';

  beforeAll(async () => {
    const societeA = await db.societe.create({ data: { nom: `A ${marque}`, type: 'FRANCHISEE' } });
    const societeB = await db.societe.create({ data: { nom: `B ${marque}`, type: 'FRANCHISEE' } });
    const integree = await db.societe.create({ data: { nom: `I ${marque}`, type: 'INTEGREE' } });
    const ra = await db.region.create({ data: { nom: `Ra ${marque}` } });
    const rb = await db.region.create({ data: { nom: `Rb ${marque}` } });
    regionA = ra.id;
    const mk = (
      nom: string,
      societeId: string,
      regionId: string,
      type: 'FRANCHISE' | 'SUCCURSALE',
    ) =>
      db.centre.create({
        data: { nom: `${nom} ${marque}`, ville: 'V', departement: '99', type, societeId, regionId },
      });
    const [a1, a2, b1, sa, sb] = await Promise.all([
      mk('A1', societeA.id, ra.id, 'FRANCHISE'),
      mk('A2', societeA.id, ra.id, 'FRANCHISE'),
      mk('B1', societeB.id, ra.id, 'FRANCHISE'),
      mk('SuccA', integree.id, ra.id, 'SUCCURSALE'),
      mk('SuccB', integree.id, rb.id, 'SUCCURSALE'),
    ]);
    ids = { a1: a1.id, a2: a2.id, b1: b1.id, sa: sa.id, sb: sb.id };
  });

  afterAll(async () => {
    await db.centre.deleteMany({ where: { nom: { endsWith: marque } } });
    await db.societe.deleteMany({ where: { nom: { endsWith: marque } } });
    await db.region.deleteMany({ where: { nom: { endsWith: marque } } });
    await db.$disconnect();
  });

  const mesCentres = async (acteur: Acteur, action: Parameters<typeof listerCentres>[2]) =>
    (await listerCentres(db, acteur, action))
      .filter((c) => c.nom.endsWith(marque))
      .map((c) => c.id);

  it('un gérant ne voit que les centres de sa société, jamais ceux d’une autre', async () => {
    const gerant: Acteur = {
      id: 'g',
      actif: true,
      affectations: [
        { centreId: ids['a1']!, role: 'GERANT' },
        { centreId: ids['a2']!, role: 'GERANT' },
      ],
    };
    expect((await mesCentres(gerant, 'VUE_CENTRE')).sort()).toEqual(
      [ids['a1']!, ids['a2']!].sort(),
    );
    expect(await trouverCentre(db, gerant, 'VUE_CENTRE', ids['b1']!)).toBeNull();
    expect(await trouverCentre(db, gerant, 'VUE_CENTRE', ids['a1']!)).not.toBeNull();
  });

  it('un centre interdit et un centre inexistant donnent la même réponse', async () => {
    const resp: Acteur = {
      id: 'r',
      actif: true,
      affectations: [{ centreId: ids['a1']!, role: 'RESPONSABLE' }],
    };
    const inconnu = await trouverCentre(
      db,
      resp,
      'VUE_CENTRE',
      '00000000-0000-7000-8000-000000000000',
    );
    expect(await trouverCentre(db, resp, 'VUE_CENTRE', ids['a2']!)).toEqual(inconnu);
  });

  it('le siège voit tout le réseau, le directeur régional seulement les succursales de sa région', async () => {
    const siege: Acteur = { id: 's', actif: true, roleGlobal: 'SIEGE_QUALITE', affectations: [] };
    expect((await mesCentres(siege, 'FICHE_CENTRE')).sort()).toEqual(Object.values(ids).sort());
    const dir: Acteur = {
      id: 'd',
      actif: true,
      roleGlobal: 'DIRECTEUR_REGIONAL',
      regionId: regionA,
      affectations: [],
    };
    expect(await mesCentres(dir, 'FICHE_CENTRE')).toEqual([ids['sa']!]);
    expect(await trouverCentre(db, dir, 'FICHE_CENTRE', ids['sb']!)).toBeNull();
    expect(await trouverCentre(db, dir, 'FICHE_CENTRE', ids['a1']!)).toBeNull();
  });

  it('un acteur sans droit sur l’action ne reçoit aucun centre', async () => {
    const collab: Acteur = {
      id: 'c',
      actif: true,
      affectations: [{ centreId: ids['a1']!, role: 'COLLABORATEUR' }],
    };
    expect(await mesCentres(collab, 'SCORE_CENTRE')).toEqual([]);
    expect(await trouverCentre(db, collab, 'SCORE_CENTRE', ids['a1']!)).toBeNull();
  });

  it('applique les conditions de l’objet (tâche assignée)', async () => {
    const collab: Acteur = {
      id: 'c',
      actif: true,
      affectations: [{ centreId: ids['a1']!, role: 'COLLABORATEUR' }],
    };
    expect(await trouverCentre(db, collab, 'TACHE_REMPLIR', ids['a1']!)).toBeNull();
    expect(
      await trouverCentre(db, collab, 'TACHE_REMPLIR', ids['a1']!, { assigneAActeur: true }),
    ).not.toBeNull();
  });
});
