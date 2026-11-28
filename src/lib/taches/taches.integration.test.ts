import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import { jourUtc } from '../scores/calcul';
import {
  type DefinitionTache,
  DELAI_ENTRE_TENTATIVES_MS,
  DELAI_TACHE_BLOQUEE_MS,
  executerCycle,
  MAX_TENTATIVES,
  planifierJour,
  reprendreBloquees,
} from './service';

// Nécessite une base PostgreSQL migrée (pnpm test:integration). Les tâches de test sont factices.
describe('file des traitements de nuit', () => {
  const db = getDb();
  const s = Date.now();
  const A = `test.a.${s}`;
  const B = `test.b.${s}`;
  const appels: string[] = [];
  let echecB = 0;
  const defs: DefinitionTache[] = [
    {
      nom: A,
      ordre: 1,
      executer: async () => {
        appels.push('A');
        return { ok: 1 };
      },
    },
    {
      nom: B,
      ordre: 2,
      executer: async () => {
        appels.push('B');
        if (echecB-- > 0) throw new Error('panne simulée');
        return { ok: 2 };
      },
    },
  ];
  const t0 = new Date(Date.UTC(2031, 5, 10, 3, 0, 0));
  let adminId = '';

  beforeAll(async () => {
    adminId = (
      await db.utilisateur.create({
        data: {
          email: `test-w-${s}@exemple.fr`,
          nom: 'A',
          prenom: 'A',
          motDePasseHash: 'x',
          roleGlobal: 'ADMIN',
        },
      })
    ).id;
  });
  afterAll(async () => {
    await db.tacheNocturne.deleteMany({ where: { nom: { in: [A, B] } } });
    await db.notification.deleteMany({ where: { utilisateurId: adminId } });
    await db.journalActivite.deleteMany({
      where: { action: 'TACHE_NOCTURNE', apres: { path: ['nom'], string_contains: `.${s}` } },
    });
    await db.utilisateur.deleteMany({ where: { id: adminId } });
    await db.$disconnect();
  });

  it('ne planifie rien avant l’heure, puis une seule fois par jour', async () => {
    expect(await executerCycle(db, new Date(Date.UTC(2031, 5, 10, 0, 30)), 1, defs)).toEqual([]);
    expect(await db.tacheNocturne.count({ where: { nom: { in: [A, B] } } })).toBe(0);
    expect(await planifierJour(db, t0, defs)).toBe(2);
    expect(await planifierJour(db, t0, defs)).toBe(0);
  });

  it('exécute dans l’ordre puis ne rejoue pas la même journée', async () => {
    echecB = 0;
    const faits = await executerCycle(db, t0, 1, defs);
    expect(faits.map((f) => f.nom)).toEqual([A, B]);
    expect(appels).toEqual(['A', 'B']);
    expect(await executerCycle(db, t0, 1, defs)).toEqual([]);
    const t = await db.tacheNocturne.findFirstOrThrow({ where: { nom: A } });
    expect(t.statut).toBe('TERMINEE');
    expect(t.resultat).toEqual({ ok: 1 });
  });

  it('reprend après un échec, avec délai, puis réussit', async () => {
    const t1 = new Date(Date.UTC(2031, 5, 11, 3, 0, 0));
    echecB = 1;
    appels.length = 0;
    const a = await executerCycle(db, t1, 1, defs);
    expect(a.map((f) => `${f.nom}:${f.issue}`)).toEqual([`${A}:TERMINEE`, `${B}:REPRISE`]);
    const b = await db.tacheNocturne.findFirstOrThrow({ where: { nom: B, jour: jourUtc(t1) } });
    expect([b.statut, b.tentatives, b.erreur]).toEqual(['EN_ATTENTE', 1, 'panne simulée']);
    // Avant le délai : rien. Après : réussite.
    expect(await executerCycle(db, new Date(t1.getTime() + 60_000), 1, defs)).toEqual([]);
    const c = await executerCycle(
      db,
      new Date(t1.getTime() + DELAI_ENTRE_TENTATIVES_MS + 1000),
      1,
      defs,
    );
    expect(c.map((f) => f.issue)).toEqual(['TERMINEE']);
  });

  it('échoue définitivement après le nombre maximal de tentatives et prévient l’administrateur', async () => {
    const t2 = new Date(Date.UTC(2031, 5, 12, 3, 0, 0));
    echecB = 99;
    let maintenant = t2;
    for (let i = 0; i < MAX_TENTATIVES; i++) {
      await executerCycle(db, maintenant, 1, defs);
      maintenant = new Date(maintenant.getTime() + DELAI_ENTRE_TENTATIVES_MS * 4);
    }
    const b = await db.tacheNocturne.findFirstOrThrow({ where: { nom: B, jour: jourUtc(t2) } });
    expect([b.statut, b.tentatives]).toEqual(['ECHEC', MAX_TENTATIVES]);
    const n = await db.notification.findMany({
      where: { utilisateurId: adminId, type: 'TRAITEMENT_ECHEC' },
    });
    expect(n).toHaveLength(1);
    expect(await executerCycle(db, maintenant, 1, defs)).toEqual([]);
  });

  it('reprend une tâche restée « en cours » après un arrêt brutal', async () => {
    const t3 = new Date(Date.UTC(2031, 5, 13, 3, 0, 0));
    await planifierJour(db, t3, defs);
    await db.tacheNocturne.updateMany({
      where: { nom: A, jour: jourUtc(t3) },
      data: { statut: 'EN_COURS', debutLe: new Date(t3.getTime() - DELAI_TACHE_BLOQUEE_MS - 1000) },
    });
    expect(await reprendreBloquees(db, t3)).toBeGreaterThanOrEqual(1);
    echecB = 0;
    expect((await executerCycle(db, t3, 1, defs)).map((f) => f.issue)).toEqual([
      'TERMINEE',
      'TERMINEE',
    ]);
  });
});
