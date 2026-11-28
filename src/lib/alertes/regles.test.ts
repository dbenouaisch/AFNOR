import { describe, expect, it } from 'vitest';
import { niveauCible } from './regles';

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
