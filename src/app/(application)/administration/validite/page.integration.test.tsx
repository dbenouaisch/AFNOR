import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { getDb } from '@/lib/db';
import { peut, type Acteur } from '@/lib/droits';

// La session est doublée (cookie) ; la garde applique le vrai droit, la base est réelle.
const session = vi.hoisted(() => ({ acteur: null as unknown }));
vi.mock('@/lib/acces/garde', () => ({
  exigerSession: async () => session.acteur,
  exigerDroit: async (action: Parameters<typeof peut>[1]) => {
    if (!peut(session.acteur as Acteur, action)) throw new Error('ACCES_REFUSE');
    return session.acteur;
  },
}));
vi.mock('next/cache', () => ({ revalidatePath: () => {} }));

const { default: PageValidite } = await import('./page');
const { regler } = await import('./actions');

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

// Nécessite une base PostgreSQL migrée avec le référentiel actif (pnpm test:integration).
describe('administration : durées de validité', () => {
  const db = getDb();
  let userId = '';
  let engagementId = '';
  let avant = 12;
  let nb = 0;
  let siege: Acteur;
  let gerant: Acteur;

  beforeAll(async () => {
    userId = (
      await db.utilisateur.create({
        data: {
          email: `test-validite-${Date.now()}@exemple.fr`,
          nom: 'V',
          prenom: 'V',
          motDePasseHash: 'x',
        },
      })
    ).id;
    const e = await db.engagement.findFirstOrThrow({
      where: { critere: { referentiel: { actif: true } } },
    });
    engagementId = e.id;
    avant = e.dureeValiditeMois;
    nb = await db.engagement.count({ where: { critere: { referentiel: { actif: true } } } });
    siege = { id: userId, actif: true, roleGlobal: 'SIEGE_QUALITE', affectations: [] };
    gerant = { id: userId, actif: true, affectations: [{ centreId: userId, role: 'GERANT' }] };
  });

  afterAll(async () => {
    await db.engagement.update({ where: { id: engagementId }, data: { dureeValiditeMois: avant } });
    await db.journalActivite.deleteMany({ where: { utilisateurId: userId } });
    await db.utilisateur.delete({ where: { id: userId } });
  });

  it('le siège voit tous les engagements groupés par critère avec leur durée', async () => {
    session.acteur = siege;
    const html = renderToStaticMarkup(await PageValidite());
    expect(html).toContain('Durées de validité');
    expect(html.match(/name="mois"/g)).toHaveLength(nb);
    expect(html).toMatch(/<h2[^>]*>[^<]+<\/h2>/);
    expect(html).toContain(`value="${avant}"`);
  });

  it('un gérant est refusé', async () => {
    session.acteur = gerant;
    await expect(PageValidite()).rejects.toThrow('ACCES_REFUSE');
  });

  it('modifie la durée (1 à 60), refuse le reste', async () => {
    session.acteur = siege;
    expect(await regler({}, form({ engagementId, mois: '24' }))).toEqual({ ok: true });
    expect(
      (await db.engagement.findUniqueOrThrow({ where: { id: engagementId } })).dureeValiditeMois,
    ).toBe(24);
    for (const mois of ['0', '61', '', 'abc', '1.5']) {
      const r = await regler({}, form({ engagementId, mois }));
      expect(r.erreur).toContain('entre 1 et 60');
    }
    expect(
      (await db.engagement.findUniqueOrThrow({ where: { id: engagementId } })).dureeValiditeMois,
    ).toBe(24);
  });
});
