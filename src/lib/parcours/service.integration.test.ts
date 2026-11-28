import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import { definirEtape, ErreurParcours, lireParcours } from './service';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('parcours de certification en base', () => {
  const db = getDb();
  const s = Date.now();
  let regionId = '';
  let societeId = '';
  let centreId = '';
  let userId = '';
  let siege: Acteur;
  let gerant: Acteur;

  beforeAll(async () => {
    regionId = (await db.region.create({ data: { nom: `Test-${s}-r` } })).id;
    societeId = (await db.societe.create({ data: { nom: `Test-${s}-s`, type: 'FRANCHISEE' } })).id;
    centreId = (
      await db.centre.create({
        data: {
          nom: `Test-${s}-c`,
          ville: 'Metz',
          departement: '57',
          type: 'FRANCHISE',
          societeId,
          regionId,
        },
      })
    ).id;
    userId = (
      await db.utilisateur.create({
        data: { email: `test-p-${s}@exemple.fr`, nom: 'P', prenom: 'P', motDePasseHash: 'x' },
      })
    ).id;
    siege = { id: userId, actif: true, roleGlobal: 'SIEGE_QUALITE', affectations: [] };
    gerant = { id: userId, actif: true, affectations: [{ centreId, role: 'GERANT' }] };
  });
  afterAll(async () => {
    await db.journalActivite.deleteMany({ where: { entiteId: centreId } });
    await db.centre.deleteMany({ where: { id: centreId } });
    await db.utilisateur.deleteMany({ where: { id: userId } });
    await db.societe.deleteMany({ where: { id: societeId } });
    await db.region.deleteMany({ where: { id: regionId } });
    await db.$disconnect();
  });

  it('démarre à venir et refuse le gérant', async () => {
    expect((await lireParcours(db, centreId)).etapes.every((e) => e.statut === 'A_VENIR')).toBe(
      true,
    );
    await expect(
      definirEtape(db, gerant, centreId, { etape: 'AUTO_EVALUATION', statut: 'EN_COURS' }),
    ).rejects.toBeInstanceOf(ErreurParcours);
  });
  it('fait avancer le parcours dans l’ordre et calcule les échéances', async () => {
    await definirEtape(db, siege, centreId, {
      etape: 'AUTO_EVALUATION',
      statut: 'FAIT',
      date: '2026-01-10',
    });
    await expect(
      definirEtape(db, siege, centreId, { etape: 'AUDIT_SUR_SITE', statut: 'EN_COURS' }),
    ).rejects.toThrow(/Recevabilité/);
    for (const [etape, date] of [
      ['RECEVABILITE', '2026-02-01'],
      ['AUDIT_SUR_SITE', '2026-03-01'],
      ['RAPPORT', '2026-03-20'],
      ['CERTIFICAT', '2026-04-15'],
    ] as const) {
      await definirEtape(db, siege, centreId, { etape, statut: 'FAIT', date });
    }
    const p = await lireParcours(db, centreId);
    expect(p.etapes.map((e) => e.statut)).toEqual([
      'FAIT',
      'FAIT',
      'FAIT',
      'FAIT',
      'FAIT',
      'A_VENIR',
    ]);
    expect(p.validJusqu?.toISOString().slice(0, 10)).toBe('2029-04-15');
    expect(p.prochainSuivi?.toISOString().slice(0, 10)).toBe('2027-04-15');
  });
  it('journalise chaque changement', async () => {
    expect(
      await db.journalActivite.count({ where: { entiteId: centreId, action: 'parcours.etape' } }),
    ).toBe(5);
  });
});
