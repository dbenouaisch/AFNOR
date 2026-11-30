import { describe, expect, it } from 'vitest';
import { chiffrer, dechiffrer } from '../auth/chiffrement';

const SECRET = 'x'.repeat(40);

describe('chiffrement des réglages', () => {
  it("chiffrer avec l'usage reglages ne se déchiffre pas avec secret-mfa", () => {
    const c = chiffrer('mot de passe smtp', SECRET, 'reglages');
    expect(dechiffrer(c, SECRET, 'reglages')).toBe('mot de passe smtp');
    expect(() => dechiffrer(c, SECRET, 'secret-mfa')).toThrow();
    expect(() => dechiffrer(c, SECRET)).toThrow();
  });

  it("l'usage par défaut reste secret-mfa (secrets MFA existants lisibles)", () => {
    const c = chiffrer('JBSWY3DPEHPK3PXP', SECRET);
    expect(dechiffrer(c, SECRET, 'secret-mfa')).toBe('JBSWY3DPEHPK3PXP');
  });
});
