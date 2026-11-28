import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import {
  compterNonLues,
  listerNotifications,
  marquerLue,
  notifier,
  toutMarquerLu,
} from './service';

describe('notifications en base', () => {
  const db = getDb();
  const s = Date.now();
  let a = '';
  let b = '';

  beforeAll(async () => {
    const mk = (n: string) =>
      db.utilisateur.create({
        data: { email: `test-notif-${n}-${s}@exemple.fr`, nom: n, prenom: n, motDePasseHash: 'x' },
      });
    a = (await mk('a')).id;
    b = (await mk('b')).id;
  });

  afterAll(async () => {
    await db.utilisateur.deleteMany({ where: { id: { in: [a, b] } } });
    await db.$disconnect();
  });

  it('compte, marque comme lue et ne touche jamais aux notifications d’un autre', async () => {
    await notifier(db, { utilisateurId: a, type: 'ACCES_MODIFIE', titre: 't1', message: 'm1' });
    await notifier(db, { utilisateurId: a, type: 'ACCES_MODIFIE', titre: 't2', message: 'm2' });
    await notifier(db, { utilisateurId: b, type: 'ACCES_MODIFIE', titre: 't3', message: 'm3' });
    expect(await compterNonLues(db, a)).toBe(2);
    const [premiere] = await listerNotifications(db, a);
    await marquerLue(db, b, premiere!.id); // mauvais utilisateur : sans effet
    expect(await compterNonLues(db, a)).toBe(2);
    await marquerLue(db, a, premiere!.id);
    expect(await compterNonLues(db, a)).toBe(1);
    await toutMarquerLu(db, a);
    expect(await compterNonLues(db, a)).toBe(0);
    expect(await compterNonLues(db, b)).toBe(1);
    expect((await listerNotifications(db, a)).every((n) => n.utilisateurId === a)).toBe(true);
  });
});
