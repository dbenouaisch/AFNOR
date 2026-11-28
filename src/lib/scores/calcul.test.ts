import { describe, expect, it } from 'vitest';
import {
  estSuspendue,
  moyenneScores,
  scoreEngagement,
  scoreGlobal,
  tauxSurFenetre,
  tendance,
} from './calcul';

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe('taux sur fenêtre glissante', () => {
  const mesures = [
    { jour: d('2026-11-01'), numerateur: 8, denominateur: 10 },
    { jour: d('2026-11-20'), numerateur: 9, denominateur: 10 },
    { jour: d('2026-08-01'), numerateur: 0, denominateur: 50 }, // hors fenêtre de 90 jours
  ];
  it('cumule numérateurs et dénominateurs dans la fenêtre seulement', () => {
    const r = tauxSurFenetre(mesures, d('2026-11-28'), 90);
    expect(r).toEqual({ numerateur: 17, denominateur: 20, tauxPct: 85 });
  });
  it('la borne de début de fenêtre est incluse', () => {
    const r = tauxSurFenetre(
      [{ jour: d('2026-11-26'), numerateur: 1, denominateur: 1 }],
      d('2026-11-28'),
      3,
    );
    expect(r.tauxPct).toBe(100);
    const hors = tauxSurFenetre(
      [{ jour: d('2026-11-25'), numerateur: 1, denominateur: 1 }],
      d('2026-11-28'),
      3,
    );
    expect(hors.tauxPct).toBeNull();
  });
  it('sans observation, la règle n’est pas évaluable (pas de 0 % ni de 100 % inventé)', () => {
    expect(tauxSurFenetre([], d('2026-11-28'), 90).tauxPct).toBeNull();
    expect(
      tauxSurFenetre(
        [{ jour: d('2026-11-28'), numerateur: 0, denominateur: 0 }],
        d('2026-11-28'),
        90,
      ).tauxPct,
    ).toBeNull();
  });
  it('plafonne à 100 % et arrondit à deux décimales', () => {
    expect(
      tauxSurFenetre(
        [{ jour: d('2026-11-28'), numerateur: 12, denominateur: 10 }],
        d('2026-11-28'),
        90,
      ).tauxPct,
    ).toBe(100);
    expect(
      tauxSurFenetre(
        [{ jour: d('2026-11-28'), numerateur: 1, denominateur: 3 }],
        d('2026-11-28'),
        90,
      ).tauxPct,
    ).toBe(33.33);
  });
});

describe('suspension', () => {
  it('suspend au-delà du délai, pas avant', () => {
    expect(estSuspendue(d('2026-11-25'), d('2026-11-28'), 3)).toBe(false);
    expect(estSuspendue(d('2026-11-24'), d('2026-11-28'), 3)).toBe(true);
  });
  it('suspend en l’absence de toute mesure', () => {
    expect(estSuspendue(null, d('2026-11-28'))).toBe(true);
  });
});

describe('scores', () => {
  it('moyenne les règles évaluables et ignore les autres', () => {
    expect(scoreEngagement([100, 80, null])).toBe(90);
    expect(scoreEngagement([null, null])).toBeNull();
    expect(scoreEngagement([])).toBeNull();
  });
  it('moyenne les engagements mesurés', () => {
    expect(scoreGlobal([90, null, 70])).toBe(80);
    expect(scoreGlobal([null])).toBeNull();
  });
  it('moyenne du réseau', () => {
    expect(moyenneScores([80, 90, null])).toBe(85);
  });
});

describe('tendance', () => {
  it('compare avec un seuil d’un point', () => {
    expect(tendance(85, 80)).toBe('HAUSSE');
    expect(tendance(80, 85)).toBe('BAISSE');
    expect(tendance(80.5, 80)).toBe('STABLE');
    expect(tendance(81, 80)).toBe('HAUSSE');
    expect(tendance(null, 80)).toBeNull();
  });
});
