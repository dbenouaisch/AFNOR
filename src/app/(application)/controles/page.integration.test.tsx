import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { getDb } from '@/lib/db';
import type { Acteur } from '@/lib/droits';

// La garde est doublée (l'acteur vient normalement du cookie de session) ; la base et le registre sont réels.
const garde = vi.hoisted(() => ({ acteur: null as unknown }));
vi.mock('@/lib/acces/garde', () => ({ exigerDroit: async () => garde.acteur }));
// notFound() lève une erreur que Next intercepte ; ici on la laisse remonter.
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));

const { default: PageControles } = await import('./page');

const rendre = async (params: Record<string, string> = {}, acteur?: Acteur) => {
  if (acteur) garde.acteur = acteur;
  return renderToStaticMarkup(await PageControles({ searchParams: Promise.resolve(params) }));
};

// Nécessite une base PostgreSQL migrée avec le référentiel actif (pnpm test:integration).
describe('page Contrôles', () => {
  const db = getDb();
  const s = Date.now();
  let regionA = '';
  let regionB = '';
  let societeId = '';
  let c1 = '';
  let c2 = '';
  let c3 = '';
  let userId = '';
  let nbEngagements = 0;
  let siege: Acteur;
  let collab: Acteur;
  let directeur: Acteur;

  beforeAll(async () => {
    regionA = (await db.region.create({ data: { nom: `Test-${s}-ra` } })).id;
    regionB = (await db.region.create({ data: { nom: `Test-${s}-rb` } })).id;
    societeId = (await db.societe.create({ data: { nom: `Test-${s}-s`, type: 'FRANCHISEE' } })).id;
    const mk = async (
      n: string,
      regionId: string,
      type: 'FRANCHISE' | 'SUCCURSALE' = 'SUCCURSALE',
    ) =>
      (
        await db.centre.create({
          data: {
            nom: `Test-${s}-${n}`,
            ville: 'Metz',
            departement: '57',
            type,
            societeId,
            regionId,
          },
        })
      ).id;
    c1 = await mk('c1', regionA);
    c2 = await mk('c2', regionA);
    c3 = await mk('c3', regionB);
    userId = (
      await db.utilisateur.create({
        data: { email: `test-ctl-${s}@exemple.fr`, nom: 'C', prenom: 'C', motDePasseHash: 'x' },
      })
    ).id;
    nbEngagements = await db.engagement.count({
      where: { critere: { referentiel: { actif: true } } },
    });
    siege = { id: userId, actif: true, roleGlobal: 'SIEGE_QUALITE', affectations: [] };
    collab = { id: userId, actif: true, affectations: [{ centreId: c1, role: 'COLLABORATEUR' }] };
    directeur = {
      id: userId,
      actif: true,
      roleGlobal: 'DIRECTEUR_REGIONAL',
      regionId: regionA,
      affectations: [],
    };
  });

  afterAll(async () => {
    await db.centre.deleteMany({ where: { id: { in: [c1, c2, c3] } } });
    await db.societe.delete({ where: { id: societeId } });
    await db.region.deleteMany({ where: { id: { in: [regionA, regionB] } } });
    await db.utilisateur.delete({ where: { id: userId } });
  });

  it('le référentiel actif contient des engagements', () => {
    expect(nbEngagements).toBeGreaterThan(0);
  });

  it('siège : matrice avec compteurs par statut', async () => {
    const html = await rendre({}, siege);
    expect(html).toContain('Matrice des contrôles');
    expect(html).toContain('Nombre de contrôles par statut');
    for (const c of [c1, c2, c3]) expect(html).toContain(`centre=${c}`);
    // Chaque couple centre × engagement est « Jamais vérifié » : les compteurs le reflètent.
    const jamais = new RegExp(`Jamais vérifié</span> (\\d+)</li>`).exec(html);
    expect(Number(jamais?.[1])).toBeGreaterThanOrEqual(3 * nbEngagements);
  });

  it('collaborateur : vue de son centre seulement, une ligne par engagement, bouton Vérifier', async () => {
    const html = await rendre({}, collab);
    expect(html).not.toContain('Matrice des contrôles');
    expect(html).toContain(`Test-${s}-c1`);
    expect(html).not.toContain(`Test-${s}-c2`);
    expect(html.match(/>Vérifier</g)).toHaveLength(nbEngagements);
    expect(html).toContain(`href="/controles/${c1}/`);
  });

  it('collaborateur : un autre centre est introuvable', async () => {
    await expect(rendre({ vue: 'centre', centre: c2 }, collab)).rejects.toThrow('NOT_FOUND');
  });

  it('siège : pas de bouton Vérifier (droit de saisie réservé aux centres)', async () => {
    const html = await rendre({ vue: 'centre', centre: c1 }, siege);
    expect(html).toContain(`Test-${s}-c1`);
    expect(html).not.toContain('>Vérifier<');
  });

  it('directeur régional : seulement les centres de sa région', async () => {
    const html = await rendre({}, directeur);
    expect(html).toContain('Matrice des contrôles');
    expect(html).toContain(`centre=${c1}`);
    expect(html).toContain(`centre=${c2}`);
    expect(html).not.toContain(`centre=${c3}`);
  });
});
