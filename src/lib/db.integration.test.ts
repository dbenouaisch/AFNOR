import { afterAll, describe, expect, it } from 'vitest';
import { getDb } from './db';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('base de données', () => {
  const db = getDb();

  afterAll(async () => {
    await db.$disconnect();
  });

  it('répond à une requête simple', async () => {
    const rows = await db.$queryRaw<{ ok: number }[]>`SELECT 1 AS ok`;
    expect(rows[0]?.ok).toBe(1);
  });

  it('crée et relit un centre avec un identifiant UUID', async () => {
    const created = await db.centre.create({
      data: { nom: 'Centre de test', type: 'FRANCHISE' },
    });
    try {
      expect(created.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/);
      const found = await db.centre.findUnique({ where: { id: created.id } });
      expect(found?.nom).toBe('Centre de test');
    } finally {
      await db.centre.delete({ where: { id: created.id } });
    }
  });
});
