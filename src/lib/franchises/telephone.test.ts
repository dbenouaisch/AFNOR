import { describe, expect, it } from 'vitest';
import { afficherTelephone, normaliserTelephone } from './telephone';

describe('normaliserTelephone', () => {
  it('met les formats français au format international', () => {
    expect(normaliserTelephone('06 12 34 56 78')).toBe('+33612345678');
    expect(normaliserTelephone('06.12.34.56.78')).toBe('+33612345678');
    expect(normaliserTelephone('+33 6 12 34 56 78')).toBe('+33612345678');
    expect(normaliserTelephone('0033612345678')).toBe('+33612345678');
  });
  it('garde un numéro étranger', () => {
    expect(normaliserTelephone('+32 470 12 34 56')).toBe('+32470123456');
  });
  it('refuse ce qui n’est pas un numéro', () => {
    expect(normaliserTelephone('12345')).toBeNull();
    expect(normaliserTelephone('06 12 34 56 7')).toBeNull();
    expect(normaliserTelephone('abc')).toBeNull();
  });
});

describe('afficherTelephone', () => {
  it('affiche un numéro français à la française, un autre avec son indicatif', () => {
    expect(afficherTelephone('+33612345678')).toBe('06 12 34 56 78');
    expect(afficherTelephone('+32470123456')).toBe('+32 470123456');
  });
});
