import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import { indicateursExigence } from './indicateurs';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('indicateurs calculés des exigences complémentaires', () => {
  const db = getDb();
  const s = Date.now();
  const AUJ = new Date(Date.UTC(2026, 10, 30));
  const il_y_a = (j: number) => new Date(AUJ.getTime() - j * 86_400_000);
  let regionId = '';
  let societeId = '';
  let centreId = '';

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
    const reclamation = (creeLe: Date, clotureeLe: Date | null) =>
      db.action.create({
        data: {
          centreId,
          titre: `Test-${s}-reclamation`,
          type: 'RECLAMATION',
          echeance: creeLe,
          createdAt: creeLe,
          statut: clotureeLe ? 'CLOTUREE' : 'OUVERTE',
          clotureeLe,
        },
      });
    await reclamation(il_y_a(14), il_y_a(7)); // 5 jours ouvrables : dans le délai
    await reclamation(il_y_a(14), il_y_a(6)); // 6 jours ouvrables : hors délai
    await reclamation(il_y_a(400), il_y_a(390)); // hors fenêtre de 12 mois
    const dossier = await db.dossier.create({
      data: { centreId, code: `Test-${s}-d`, refHash: `Test-${s}-h` },
    });
    await db.seanceControle.create({
      data: {
        dossierId: dossier.id,
        type: 'M3',
        statut: 'REALISEE',
        dateRealisee: il_y_a(10),
        satisfaction: 'TRES_SATISFAIT',
      },
    });
    await db.seanceControle.create({
      data: {
        dossierId: dossier.id,
        type: 'M6',
        statut: 'REALISEE',
        dateRealisee: il_y_a(5),
        satisfaction: 'PEU_SATISFAIT',
      },
    });
  });

  afterAll(async () => {
    await db.seanceControle.deleteMany({ where: { dossier: { centreId } } });
    await db.dossier.deleteMany({ where: { centreId } });
    await db.action.deleteMany({ where: { centreId } });
    await db.centre.delete({ where: { id: centreId } });
    await db.societe.delete({ where: { id: societeId } });
    await db.region.delete({ where: { id: regionId } });
  });

  it('réclamations : part clôturée sous 5 jours ouvrables sur 12 mois', async () => {
    const [i] = await indicateursExigence(db, centreId, 'RECLAMATIONS', AUJ);
    expect(i).toMatchObject({ valeur: '50 %', detail: '1 sur 2 clôturées', ecart: true });
  });

  it('satisfaction : part de satisfaits parmi les séances réalisées', async () => {
    const [i] = await indicateursExigence(db, centreId, 'SATISFACTION', AUJ);
    expect(i).toMatchObject({ valeur: '50 %', ecart: true });
  });

  it('exigence non mesurable ou engagement du tableau : aucun indicateur', async () => {
    expect(await indicateursExigence(db, centreId, 'PERSONNEL', AUJ)).toEqual([]);
    expect(await indicateursExigence(db, centreId, null, AUJ)).toEqual([]);
  });
});
