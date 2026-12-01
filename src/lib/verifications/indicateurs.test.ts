import { describe, expect, it } from 'vitest';
import { cleExigence, EXIGENCES_COMPLEMENTAIRES } from '../referentiel/exigences-complementaires';
import { indicateurReclamations, indicateurSatisfaction, joursOuvrables } from './indicateurs';

const AUJ = new Date(Date.UTC(2026, 10, 30));
const il_y_a = (j: number) => new Date(AUJ.getTime() - j * 86_400_000);

describe('indicateur des réclamations (5 jours ouvrables, § 2.1.3.2)', () => {
  // AUJ = lundi 30/11/2026.
  it('compte les jours ouvrables : le week-end ne compte pas', () => {
    expect(joursOuvrables(il_y_a(10), il_y_a(3))).toBe(5); // vendredi 20 → vendredi 27
    expect(joursOuvrables(il_y_a(14), il_y_a(6))).toBe(6); // lundi 16 → mardi 24
    expect(joursOuvrables(AUJ, AUJ)).toBe(0);
  });

  it('5 jours ouvrables inclus dans le délai, 6 hors délai ; les annulées sont ignorées', () => {
    const i = indicateurReclamations(
      [
        { creeLe: il_y_a(14), clotureeLe: il_y_a(7), statut: 'CLOTUREE' }, // 5 j ouvrables
        { creeLe: il_y_a(14), clotureeLe: il_y_a(6), statut: 'CLOTUREE' }, // 6 j ouvrables
        { creeLe: il_y_a(10), clotureeLe: il_y_a(3), statut: 'CLOTUREE' }, // 7 j calendaires, 5 ouvrables
        { creeLe: il_y_a(40), clotureeLe: null, statut: 'ANNULEE' },
      ],
      AUJ,
    );
    expect(i.libelle).toBe('Réclamations clôturées sous 5 jours ouvrables (12 mois)');
    expect(i.valeur).toBe('67 %');
    expect(i.detail).toBe('2 sur 3 clôturées');
    expect(i.ecart).toBe(true);
  });

  it('signale une réclamation ouverte depuis plus de 5 jours ouvrables, pas une récente', () => {
    const i = indicateurReclamations(
      [
        { creeLe: il_y_a(14), clotureeLe: il_y_a(9), statut: 'CLOTUREE' },
        { creeLe: il_y_a(10), clotureeLe: null, statut: 'EN_COURS' }, // 6 j ouvrables
        { creeLe: il_y_a(7), clotureeLe: null, statut: 'OUVERTE' }, // 5 j ouvrables
      ],
      AUJ,
    );
    expect(i.valeur).toBe('100 %');
    expect(i.detail).toBe('1 sur 1 clôturée · 1 encore ouverte depuis plus de 5 jours ouvrables');
    expect(i.ecart).toBe(true);
  });

  it('sans réclamation : aucun écart', () => {
    expect(indicateurReclamations([], AUJ)).toMatchObject({ valeur: 'Aucune', ecart: false });
  });
});

describe('indicateur de satisfaction', () => {
  it('part de satisfaits et nombre de peu ou pas satisfaits', () => {
    const i = indicateurSatisfaction(['TRES_SATISFAIT', 'SATISFAIT', 'MITIGE', 'PAS_SATISFAIT']);
    expect(i.valeur).toBe('50 %');
    expect(i.detail).toBe('2 sur 4 séances de suivi · 1 peu ou pas satisfait');
    expect(i.ecart).toBe(true);
  });

  it('sans mesure : écart, puisque la norme demande de mesurer', () => {
    expect(indicateurSatisfaction([])).toMatchObject({ valeur: 'Aucune mesure', ecart: true });
  });
});

describe('exigences complémentaires', () => {
  it('trois exigences, reconnues par leur libellé', () => {
    expect(EXIGENCES_COMPLEMENTAIRES).toHaveLength(3);
    expect(cleExigence('Réponse aux réclamations sous 5 jours ouvrables')).toBe('RECLAMATIONS');
    expect(cleExigence('Réclamations traitées sous 15 jours')).toBeNull();
    expect(cleExigence('Hygiène')).toBeNull();
  });
});
