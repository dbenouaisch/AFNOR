import { describe, expect, it } from 'vitest';
import { cleExigence, EXIGENCES_COMPLEMENTAIRES } from '../referentiel/exigences-complementaires';
import { indicateurReclamations, indicateurSatisfaction } from './indicateurs';

const AUJ = new Date(Date.UTC(2026, 10, 30));
const il_y_a = (j: number) => new Date(AUJ.getTime() - j * 86_400_000);

describe('indicateur des réclamations', () => {
  it('compte les clôtures sous 15 jours (15 inclus) et ignore les annulées', () => {
    const i = indicateurReclamations(
      [
        { creeLe: il_y_a(40), clotureeLe: il_y_a(25), statut: 'CLOTUREE' }, // 15 j : dans le délai
        { creeLe: il_y_a(40), clotureeLe: il_y_a(24), statut: 'CLOTUREE' }, // 16 j : hors délai
        { creeLe: il_y_a(40), clotureeLe: null, statut: 'ANNULEE' },
      ],
      AUJ,
    );
    expect(i.valeur).toBe('50 %');
    expect(i.detail).toBe('1 sur 2 clôturées');
    expect(i.ecart).toBe(true);
  });

  it('signale une réclamation ouverte depuis plus de 15 jours, pas une récente', () => {
    const i = indicateurReclamations(
      [
        { creeLe: il_y_a(20), clotureeLe: il_y_a(18), statut: 'CLOTUREE' },
        { creeLe: il_y_a(16), clotureeLe: null, statut: 'EN_COURS' },
        { creeLe: il_y_a(3), clotureeLe: null, statut: 'OUVERTE' },
      ],
      AUJ,
    );
    expect(i.valeur).toBe('100 %');
    expect(i.detail).toBe('1 sur 1 clôturée · 1 encore ouverte depuis plus de 15 jours');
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
  it('cinq exigences, reconnues par leur libellé', () => {
    expect(EXIGENCES_COMPLEMENTAIRES).toHaveLength(5);
    expect(cleExigence('Réclamations traitées sous 15 jours')).toBe('RECLAMATIONS');
    expect(cleExigence('Hygiène')).toBeNull();
  });
});
