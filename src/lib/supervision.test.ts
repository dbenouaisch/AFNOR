import { describe, expect, it } from 'vitest';
import { jetonValide } from './supervision';

describe('jeton de supervision', () => {
  const J = 'un-jeton-de-supervision-de-plus-de-24-caracteres';
  it('accepte le bon jeton seulement', () => {
    expect(jetonValide(J, J)).toBe(true);
    expect(jetonValide(J + 'x', J)).toBe(false);
    expect(jetonValide('court', J)).toBe(false);
    expect(jetonValide(null, J)).toBe(false);
  });
  it('refuse tout si le jeton attendu est absent ou trop court', () => {
    expect(jetonValide('x', undefined)).toBe(false);
    expect(jetonValide('court', 'court')).toBe(false);
  });
});
