import { describe, expect, it } from 'vitest';
import { evolutionDepuisCourbe, repartitionParStatut } from './accueil';

describe('répartition par statut', () => {
  it('compte chaque statut et garde les centres sans score à part', () => {
    const r = repartitionParStatut([
      { statut: 'A_PRIORISER' },
      { statut: 'A_PRIORISER' },
      { statut: 'ON_Y_VA' },
      { statut: 'BIEN_PARTI' },
      { statut: null },
    ]);
    expect(r).toEqual({ aPrioriser: 2, onYMet: 1, bienParti: 1, nonMesures: 1 });
  });
  it('la somme des parts égale le nombre de centres', () => {
    const cartes = [{ statut: null }, { statut: 'BIEN_PARTI' as const }];
    expect(Object.values(repartitionParStatut(cartes)).reduce((a, b) => a + b, 0)).toBe(
      cartes.length,
    );
  });
});

describe('évolution du réseau', () => {
  it('mesure l’écart entre le premier et le dernier point', () => {
    const e = evolutionDepuisCourbe([
      { jour: '2026-06-01', valeurPct: 70 },
      { jour: '2026-09-01', valeurPct: 75 },
      { jour: '2026-11-28', valeurPct: 79.4 },
    ]);
    expect(e?.deltaPoints).toBe(9.4);
    expect(e?.depart.jour).toBe('2026-06-01');
  });
  it('est absente sans au moins deux points', () => {
    expect(evolutionDepuisCourbe([])).toBeNull();
    expect(evolutionDepuisCourbe([{ jour: '2026-11-28', valeurPct: 80 }])).toBeNull();
  });
});
