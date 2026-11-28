import { describe, expect, it } from 'vitest';
import { moyennesHebdomadaires, niveauCible, teinteScore } from './regles';

const AUJ = new Date('2026-12-31T00:00:00Z');
const serie = (jours: number, pct: number, finPct = pct) =>
  Array.from({ length: jours }, (_, i) => ({
    jour: new Date(AUJ.getTime() - (jours - 1 - i) * 86_400_000),
    pct: i === jours - 1 ? finPct : pct,
  }));

describe('niveau d’alerte selon l’historique des scores', () => {
  it('ne déclenche rien sans score ou à 90 % et plus', () => {
    expect(niveauCible([], AUJ)).toBeNull();
    expect(niveauCible(serie(30, 95), AUJ)).toBeNull();
    expect(niveauCible(serie(30, 60, 90), AUJ)).toBeNull();
  });
  it('Information : le dernier score est sous 90 %', () => {
    expect(niveauCible(serie(5, 85), AUJ)).toBe('INFORMATION');
  });
  it('Alerte : sous 80 % pendant 14 jours', () => {
    expect(niveauCible(serie(14, 75), AUJ)).toBe('ALERTE');
    expect(niveauCible(serie(13, 75), AUJ)).toBe('INFORMATION');
    expect(niveauCible(serie(14, 85), AUJ)).toBe('INFORMATION');
  });
  it('Escalade : sous 70 % pendant 28 jours', () => {
    expect(niveauCible(serie(28, 60), AUJ)).toBe('ESCALADE');
    expect(niveauCible(serie(27, 60), AUJ)).toBe('ALERTE');
    expect(niveauCible(serie(28, 72), AUJ)).toBe('ALERTE');
  });
  it('un jour au-dessus du seuil casse la durée', () => {
    const h = serie(28, 60);
    h[10] = { ...h[10]!, pct: 85 };
    expect(niveauCible(h, AUJ)).toBe('ALERTE');
  });
});

describe('carte de chaleur hebdomadaire', () => {
  const J = new Date('2027-03-01T00:00:00Z');
  const jMoins = (n: number) => new Date(J.getTime() - n * 86_400_000);
  it('moyenne par semaine glissante, null sans score', () => {
    const m = moyennesHebdomadaires(
      [
        { jour: jMoins(0), pct: 80 },
        { jour: jMoins(6), pct: 60 },
        { jour: jMoins(7), pct: 50 },
        { jour: jMoins(200), pct: 10 },
      ],
      J,
    );
    expect(m).toHaveLength(12);
    expect(m[11]).toBe(70);
    expect(m[10]).toBe(50);
    expect(m[0]).toBeNull();
  });
  it('teintes', () => {
    expect(teinteScore(null)).toBe('vide');
    expect(teinteScore(69.9)).toBe('danger');
    expect(teinteScore(70)).toBe('attention');
    expect(teinteScore(90)).toBe('ok');
  });
});
