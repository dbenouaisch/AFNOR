import { describe, expect, it } from 'vitest';
import { CLES_PARAMETRES, seuilsDepuisParametres, statutDuScore, validerSeuils } from './bareme';
import { REFERENTIEL_NF518_R6 } from './nf518-r6';

const S = { aPrioriser: 70, bienParti: 90 };

describe('barème des statuts', () => {
  it('applique les bornes : 69 à prioriser, 70 on s’y met, 89 on s’y met, 90 bien parti', () => {
    expect(statutDuScore(0, S)).toBe('A_PRIORISER');
    expect(statutDuScore(69.9, S)).toBe('A_PRIORISER');
    expect(statutDuScore(70, S)).toBe('ON_Y_VA');
    expect(statutDuScore(89.9, S)).toBe('ON_Y_VA');
    expect(statutDuScore(90, S)).toBe('BIEN_PARTI');
    expect(statutDuScore(100, S)).toBe('BIEN_PARTI');
  });

  it('suit des seuils modifiés', () => {
    const exigeant = { aPrioriser: 80, bienParti: 95 };
    expect(statutDuScore(79, exigeant)).toBe('A_PRIORISER');
    expect(statutDuScore(92, exigeant)).toBe('ON_Y_VA');
    expect(statutDuScore(95, exigeant)).toBe('BIEN_PARTI');
  });

  it('refuse un score ou des seuils incohérents', () => {
    expect(() => statutDuScore(-1, S)).toThrow();
    expect(() => statutDuScore(101, S)).toThrow();
    expect(() => statutDuScore(Number.NaN, S)).toThrow();
    expect(() => validerSeuils({ aPrioriser: 90, bienParti: 70 })).toThrow();
    expect(() => validerSeuils({ aPrioriser: 70, bienParti: 70 })).toThrow();
    expect(() => validerSeuils({ aPrioriser: -5, bienParti: 70 })).toThrow();
    expect(() => validerSeuils({ aPrioriser: 70, bienParti: 120 })).toThrow();
  });

  it('lit les paramètres et retombe sur les valeurs par défaut', () => {
    expect(seuilsDepuisParametres([])).toEqual(S);
    expect(
      seuilsDepuisParametres([
        { cle: CLES_PARAMETRES.seuilAPrioriser, valeur: '60' },
        { cle: CLES_PARAMETRES.seuilBienParti, valeur: '85' },
      ]),
    ).toEqual({ aPrioriser: 60, bienParti: 85 });
  });
});

describe('référentiel NF 518 révision 6', () => {
  const criteres = REFERENTIEL_NF518_R6.criteres;
  const engagements = criteres.flatMap((c) => c.engagements);

  it('compte 8 critères et 29 engagements de service', () => {
    expect(criteres).toHaveLength(8);
    expect(engagements).toHaveLength(29);
  });

  it('n’a ni code de critère ni intitulé d’engagement en double dans un critère', () => {
    expect(new Set(criteres.map((c) => c.code)).size).toBe(criteres.length);
    for (const c of criteres) {
      expect(new Set(c.engagements.map((e) => e.libelle)).size).toBe(c.engagements.length);
    }
  });

  it('renvoie des pages de la partie 2 du PDF, dans l’ordre', () => {
    const pages = engagements.map((e) => e.page);
    expect(pages).toEqual([...pages].sort((a, b) => a - b));
    expect(Math.min(...pages)).toBeGreaterThanOrEqual(18);
    expect(Math.max(...pages)).toBeLessThanOrEqual(42);
  });
});
