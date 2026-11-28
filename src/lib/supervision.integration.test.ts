import { afterAll, describe, expect, it } from 'vitest';
import { getDb } from './db';
import { etatSupervision } from './supervision';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('état de supervision', () => {
  const db = getDb();
  const nom = `scores.evaluation`;
  const jour = new Date(Date.UTC(2032, 0, 5));
  afterAll(async () => {
    await db.tacheNocturne.deleteMany({ where: { jour } });
    await db.$disconnect();
  });

  it('est dégradé sans évaluation réussie récente, ok après une réussite', async () => {
    const t = new Date(Date.UTC(2032, 0, 5, 12));
    // On place le « maintenant » du test loin de toute donnée réelle de développement.
    const avant = await etatSupervision(db, new Date(Date.UTC(2040, 0, 1)));
    expect(avant.statut).toBe('degrade');
    expect(avant.problemes.join()).toContain('36 heures');
    await db.tacheNocturne.create({
      data: { nom, ordre: 2, jour, statut: 'TERMINEE', finLe: new Date(t.getTime() - 3600_000) },
    });
    const apres = await etatSupervision(db, t);
    expect(apres.problemes.join()).not.toContain('36 heures');
    expect(apres.traitementsNocturnes.derniereReussite).toBe(
      new Date(t.getTime() - 3600_000).toISOString(),
    );
    expect(JSON.stringify(apres)).not.toMatch(/Test-|@/);
  });
  it('signale un échec définitif récent', async () => {
    const t = new Date(Date.UTC(2032, 0, 5, 12));
    await db.tacheNocturne.create({
      data: { nom: 'imports.surveillance', ordre: 1, jour, statut: 'ECHEC', createdAt: t },
    });
    const e = await etatSupervision(db, t);
    expect(e.statut).toBe('degrade');
    expect(e.problemes.join()).toContain('échec définitif');
  });
});
