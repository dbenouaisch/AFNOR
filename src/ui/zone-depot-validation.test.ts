import { describe, expect, it } from 'vitest';
import { extensionDe, validerFichiers } from './zone-depot-validation';

const regles = { extensions: ['pdf', 'png'], tailleMaxOctets: 25 * 1024 * 1024 };

describe('extensionDe', () => {
  it('lit la dernière extension en minuscules', () => {
    expect(extensionDe('Diplome.PDF')).toBe('pdf');
    expect(extensionDe('archive.tar.gz')).toBe('gz');
    expect(extensionDe('sans-extension')).toBe('');
  });
});

describe('validerFichiers', () => {
  it('accepte les fichiers valides', () => {
    const r = validerFichiers([{ name: 'a.pdf', size: 1000 }], regles);
    expect(r.acceptes).toHaveLength(1);
    expect(r.refuses).toHaveLength(0);
  });

  it('refuse un format non autorisé, y compris une extension déguisée', () => {
    const r = validerFichiers(
      [
        { name: 'virus.exe', size: 10 },
        { name: 'photo.png.exe', size: 10 },
        { name: 'sans-extension', size: 10 },
      ],
      regles,
    );
    expect(r.acceptes).toHaveLength(0);
    expect(r.refuses.map((x) => x.motif)).toEqual([
      'format non accepté',
      'format non accepté',
      'format non accepté',
    ]);
  });

  it('refuse un fichier trop gros avec la limite dans le message', () => {
    const r = validerFichiers([{ name: 'gros.pdf', size: 26 * 1024 * 1024 }], regles);
    expect(r.refuses).toEqual([{ nom: 'gros.pdf', motif: 'plus de 25 Mo' }]);
  });

  it('accepte un fichier pile à la limite', () => {
    const r = validerFichiers([{ name: 'limite.pdf', size: 25 * 1024 * 1024 }], regles);
    expect(r.acceptes).toHaveLength(1);
  });

  it('traite un lot mixte', () => {
    const r = validerFichiers(
      [
        { name: 'ok.png', size: 5 },
        { name: 'non.zip', size: 5 },
      ],
      regles,
    );
    expect(r.acceptes.map((f) => f.name)).toEqual(['ok.png']);
    expect(r.refuses.map((f) => f.nom)).toEqual(['non.zip']);
  });
});
