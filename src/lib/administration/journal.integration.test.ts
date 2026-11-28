import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import { journaliser } from '../journal';
import { JournalInterdit, lireJournal } from './journal';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('lecture du journal', () => {
  const db = getDb();
  const s = Date.now();
  const action = `TEST_JOURNAL_${s}`;
  let id = '';
  const admin: Acteur = { id: 'a', actif: true, roleGlobal: 'ADMIN', affectations: [] };
  const siege: Acteur = { id: 's', actif: true, roleGlobal: 'SIEGE_QUALITE', affectations: [] };

  beforeAll(async () => {
    id = (
      await db.utilisateur.create({
        data: { email: `test-j-${s}@exemple.fr`, nom: 'Jn', prenom: 'J', motDePasseHash: 'x' },
      })
    ).id;
    for (let i = 0; i < 3; i++)
      await journaliser(db, { utilisateurId: id, action, entite: 'Test' });
    await journaliser(db, { utilisateurId: null, action: `${action}_SYS`, entite: 'Test' });
  });
  afterAll(async () => {
    await db.journalActivite.deleteMany({ where: { action: { startsWith: action } } });
    await db.utilisateur.deleteMany({ where: { id } });
    await db.$disconnect();
  });

  it('est réservée à l’administrateur', async () => {
    await expect(lireJournal(db, siege, {})).rejects.toBeInstanceOf(JournalInterdit);
  });
  it('filtre par action et par personne, du plus récent au plus ancien', async () => {
    const r = await lireJournal(db, admin, { action });
    expect(r.total).toBe(4);
    expect(r.lignes[0]!.le >= r.lignes[3]!.le).toBe(true);
    expect((await lireJournal(db, admin, { action, utilisateur: `test-j-${s}` })).total).toBe(3);
  });
  it('filtre par date', async () => {
    const jour = new Date().toISOString().slice(0, 10);
    expect((await lireJournal(db, admin, { action, du: jour, au: jour })).total).toBe(4);
    expect((await lireJournal(db, admin, { action, au: '2020-01-01' })).total).toBe(0);
  });
});
