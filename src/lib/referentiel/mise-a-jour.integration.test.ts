import { describe, expect, it } from 'vitest';
import { getDb } from '../db';
import { mettreAJourReferentiel } from './mise-a-jour';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('mise à jour du référentiel au déploiement', () => {
  const db = getDb();

  it('idempotente, et ne touche ni aux durées réglées ni aux paramètres réglés', async () => {
    const premier = await mettreAJourReferentiel(db);
    expect(premier.engagements).toBeGreaterThanOrEqual(34);
    const hygiene = await db.engagement.findFirstOrThrow({
      where: { libelle: 'Hygiène', critere: { referentiel: { code: 'NF518' } } },
    });
    const seuil = await db.parametre.findUniqueOrThrow({
      where: { cle: 'verification.seuilJours' },
    });
    await db.engagement.update({ where: { id: hygiene.id }, data: { dureeValiditeMois: 7 } });
    await db.parametre.update({ where: { cle: seuil.cle }, data: { valeur: '41' } });
    try {
      const second = await mettreAJourReferentiel(db);
      expect(second).toEqual({ ...premier, engagementsAjoutes: 0 });
      expect(
        (await db.engagement.findUniqueOrThrow({ where: { id: hygiene.id } })).dureeValiditeMois,
      ).toBe(7);
      expect((await db.parametre.findUniqueOrThrow({ where: { cle: seuil.cle } })).valeur).toBe(
        '41',
      );
    } finally {
      await db.engagement.update({
        where: { id: hygiene.id },
        data: { dureeValiditeMois: hygiene.dureeValiditeMois },
      });
      await db.parametre.update({ where: { cle: seuil.cle }, data: { valeur: seuil.valeur } });
    }
  });
});
