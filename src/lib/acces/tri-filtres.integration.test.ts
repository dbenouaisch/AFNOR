import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import {
  lireTri,
  listerCentresFiltres,
  type FiltresCentres,
  type TriCentres,
} from './liste-centres';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('tri et filtres de la liste des centres', () => {
  const db = getDb();
  const p = `Tri${Date.now()}`;
  const userIds: string[] = [];
  const siege: Acteur = { id: 'u', actif: true, roleGlobal: 'ADMIN', affectations: [] };

  beforeAll(async () => {
    const societe = await db.societe.create({ data: { nom: `${p}-soc`, type: 'FRANCHISEE' } });
    const region = await db.region.create({ data: { nom: `${p}-reg` } });
    const centre = (cle: string, ville: string, departement: string, actif = true) =>
      db.centre.create({
        data: {
          nom: `${p}-${cle}`,
          ville,
          departement,
          type: 'FRANCHISE',
          societeId: societe.id,
          regionId: region.id,
          actif,
        },
      });
    const personne = async (cle: string, prenom: string, nom: string) => {
      const u = await db.utilisateur.create({
        data: { email: `${p}-${cle}@exemple.fr`, prenom, nom, motDePasseHash: 'x' },
      });
      userIds.push(u.id);
      return u.id;
    };
    const lier = (utilisateurId: string, centreId: string, role: 'GERANT' | 'COLLABORATEUR') =>
      db.affectation.create({ data: { utilisateurId, centreId, role } });

    const a = await centre('a', 'Lyon', '69');
    const b = await centre('b', 'Annecy', '74');
    const c = await centre('c', 'Brest', '29');
    const d = await centre('d', 'Metz', '57', false);
    await centre('e', 'Nancy', '54'); // sans gérant

    const martin = await personne('martin', 'Alice', 'Martin');
    const durand = await personne('durand', 'Bruno', 'Durand');
    const zoe = await personne('zoe', 'Zoé', 'Zimmer');
    await lier(martin, a.id, 'GERANT');
    await lier(durand, b.id, 'GERANT');
    await lier(zoe, b.id, 'GERANT'); // deux gérants sur le centre b
    await lier(zoe, c.id, 'COLLABORATEUR'); // collaborateur : ne compte pas comme gérant
    await lier(martin, d.id, 'GERANT');
  });

  afterAll(async () => {
    await db.affectation.deleteMany({ where: { utilisateurId: { in: userIds } } });
    await db.utilisateur.deleteMany({ where: { id: { in: userIds } } });
    await db.centre.deleteMany({ where: { nom: { startsWith: p } } });
    await db.societe.deleteMany({ where: { nom: { startsWith: p } } });
    await db.region.deleteMany({ where: { nom: { startsWith: p } } });
    await db.$disconnect();
  });

  const lister = async (filtres: FiltresCentres = {}, tri: TriCentres = lireTri()) =>
    (await listerCentresFiltres(db, siege, 'FICHE_CENTRE', filtres, tri))
      .filter((c) => c.nom.startsWith(p))
      .map((c) => c.nom.slice(p.length + 1));

  it('filtre par nom, département, ville et gérant', async () => {
    expect(await lister({ nom: 'A' })).toEqual(['a']); // « A » est dans le nom du centre « a » seulement
    expect(await lister({ departement: '6' })).toEqual(['a']);
    expect(await lister({ departement: '74' })).toEqual(['b']);
    expect(await lister({ ville: 'bre' })).toEqual(['c']);
    expect(await lister({ gerant: 'martin' })).toEqual(['a']);
    expect(await lister({ gerant: 'Bruno Durand' })).toEqual(['b']);
    expect(await lister({ gerant: 'zimmer' })).toEqual(['b']); // gérant de b, simple collaborateur de c
    expect(await lister({ gerant: 'exemple.fr' })).toEqual(['a', 'b']);
  });

  it('cumule les filtres', async () => {
    expect(await lister({ gerant: 'zimmer', ville: 'annecy' })).toEqual(['b']);
    expect(await lister({ gerant: 'zimmer', ville: 'lyon' })).toEqual([]);
  });

  it('trie par nom, département, ville et gérant, dans les deux sens', async () => {
    const tri = (colonne: TriCentres['colonne'], sens: TriCentres['sens'] = 'asc') => ({
      colonne,
      sens,
    });
    expect(await lister({}, tri('nom'))).toEqual(['a', 'b', 'c', 'e']);
    expect(await lister({}, tri('nom', 'desc'))).toEqual(['e', 'c', 'b', 'a']);
    expect(await lister({}, tri('departement'))).toEqual(['c', 'e', 'a', 'b']); // 29, 54, 69, 74
    expect(await lister({}, tri('ville'))).toEqual(['b', 'c', 'a', 'e']); // Annecy, Brest, Lyon, Nancy
    expect(await lister({}, tri('ville', 'desc'))).toEqual(['e', 'a', 'c', 'b']);
    expect(await lister({}, tri('gerant'))).toEqual(['a', 'b', 'c', 'e']); // Alice Martin, Bruno Durand, puis sans gérant
    expect(await lister({}, tri('gerant', 'desc'))).toEqual(['b', 'a', 'c', 'e']); // sans gérant toujours en fin
  });

  it('cache les centres désactivés sauf pour l’administration', async () => {
    expect(await lister()).not.toContain('d');
    expect(await lister({ inclureInactifs: true })).toContain('d');
  });

  it('lit le tri de l’URL sans se laisser tromper', () => {
    expect(lireTri('ville', 'desc')).toEqual({ colonne: 'ville', sens: 'desc' });
    expect(lireTri('motDePasseHash', 'DROP')).toEqual({ colonne: 'nom', sens: 'asc' });
    expect(lireTri()).toEqual({ colonne: 'nom', sens: 'asc' });
  });
});
