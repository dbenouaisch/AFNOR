import { describe, expect, it } from 'vitest';
import { getDb } from '../db';
import { mettreAJourReferentiel } from './mise-a-jour';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('mise à jour du référentiel au déploiement', () => {
  const db = getDb();

  it('idempotente, et ne touche ni aux durées réglées ni aux paramètres réglés', async () => {
    const premier = await mettreAJourReferentiel(db);
    expect(premier.engagements).toBeGreaterThanOrEqual(32); // 29 du tableau + 3 complémentaires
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

  it('renomme un intitulé corrigé en gardant la ligne, et supprime un intitulé retiré sans données', async () => {
    await mettreAJourReferentiel(db);
    const critere = await db.critere.findFirstOrThrow({
      where: { code: 'ORGANISATION_SUIVI', referentiel: { code: 'NF518' } },
    });
    const reclamations = await db.engagement.findFirstOrThrow({
      where: { critereId: critere.id, libelle: 'Réponse aux réclamations sous 5 jours ouvrables' },
    });
    // État d'avant la correction : ancien intitulé, et une exigence retirée encore présente.
    await db.engagement.update({
      where: { id: reclamations.id },
      data: { libelle: 'Réclamations traitées sous 15 jours' },
    });
    await db.engagement.create({
      data: { critereId: critere.id, libelle: "Période d'essai proposée avant l'achat", ordre: 9 },
    });
    const b = await mettreAJourReferentiel(db);
    expect(b).toMatchObject({ engagementsRenommes: 1, engagementsRetires: 1, retraitsBloques: [] });
    expect(
      (await db.engagement.findUniqueOrThrow({ where: { id: reclamations.id } })).libelle,
    ).toBe('Réponse aux réclamations sous 5 jours ouvrables');
    expect(
      await db.engagement.count({
        where: { critereId: critere.id, libelle: "Période d'essai proposée avant l'achat" },
      }),
    ).toBe(0);
  });
});
