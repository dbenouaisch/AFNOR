import { afterAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import { LimiteurBase } from './limiteur-base';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('limiteur de connexion en base', () => {
  const db = getDb();
  const cle = (k: string) => `test-lim-${Date.now()}-${k}`;
  const k1 = cle('a');
  const k2 = cle('b');
  afterAll(async () => {
    const l = new LimiteurBase(db);
    await l.succes(k1);
    await l.succes(k2);
    await db.$disconnect();
  });

  it('bloque après 5 échecs, libère après la fenêtre, et isole les clés', async () => {
    let t = Date.now();
    const l = new LimiteurBase(db, 5, 1000, () => t);
    for (let i = 0; i < 4; i++) await l.echec(k1);
    expect(await l.bloque(k1)).toBe(false);
    await l.echec(k1);
    expect(await l.bloque(k1)).toBe(true);
    expect(await l.bloque(k2)).toBe(false);
    // Un second limiteur (autre instance ou redémarrage) voit les mêmes échecs.
    expect(await new LimiteurBase(db, 5, 1000, () => t).bloque(k1)).toBe(true);
    t += 1001;
    expect(await l.bloque(k1)).toBe(false);
  });

  it('un succès remet le compteur à zéro', async () => {
    const l = new LimiteurBase(db, 2, 60_000);
    await l.echec(k2);
    await l.succes(k2);
    await l.echec(k2);
    expect(await l.bloque(k2)).toBe(false);
    await l.echec(k2);
    expect(await l.bloque(k2)).toBe(true);
  });
});
