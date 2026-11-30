import { describe, expect, it } from 'vitest';
import { validerReglagesDropbox, validerSousDossier } from './dropbox';

describe('sous-dossier Dropbox', () => {
  it('refuse un sous-dossier qui sort de l’espace', () => {
    for (const s of [
      '../autre',
      '..',
      '.',
      '/abs',
      'a//b',
      'a/./b',
      'a/../b',
      'a/',
      'a b',
      'a\\b',
      'é',
    ]) {
      expect(() => validerSousDossier(s), s).toThrow('Sous-dossier invalide');
    }
  });

  it("accepte '' et 'preuves/2026'", () => {
    expect(validerSousDossier('')).toBe('');
    expect(validerSousDossier('preuves/2026')).toBe('preuves/2026');
    expect(validerSousDossier('Client_A-1')).toBe('Client_A-1');
  });

  it('refuse un dossier réservé en tête', () => {
    for (const s of ['documents', 'Imports/x', 'SONDE', 'documents/2026']) {
      expect(() => validerSousDossier(s), s).toThrow('réservés');
    }
    expect(validerSousDossier('preuves/documents')).toBe('preuves/documents');
    expect(validerSousDossier('documents-2026')).toBe('documents-2026');
  });

  it('refuse un sous-dossier trop long', () => {
    expect(() => validerSousDossier('a'.repeat(201))).toThrow('Sous-dossier invalide');
  });
});

describe('réglages Dropbox enregistrés', () => {
  it('valide une ligne complète et refuse un sous-dossier dangereux', () => {
    const ok = {
      accountId: 'dbid:A',
      compteEmail: 'a@exemple.fr',
      sousDossier: 'preuves',
      actif: true,
      dernierTest: null,
    };
    expect(validerReglagesDropbox(ok)).toEqual(ok);
    expect(() => validerReglagesDropbox({ ...ok, sousDossier: '../x' })).toThrow();
    expect(() => validerReglagesDropbox({ ...ok, actif: 'oui' })).toThrow();
  });
});
