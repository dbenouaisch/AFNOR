import { describe, expect, it } from 'vitest';
import { lireListeGerants } from './gerants';

describe('lecture de la liste de gérants', () => {
  it('lit les trois séparateurs et ignore les lignes vides', () => {
    expect(lireListeGerants('Roanne;a@x.fr\n\nFirminy,b@x.fr\r\nBrest\tc@x.fr\n')).toEqual([
      { centre: 'Roanne', email: 'a@x.fr' },
      { centre: 'Firminy', email: 'b@x.fr' },
      { centre: 'Brest', email: 'c@x.fr' },
    ]);
  });
  it('ignore une ligne d’en-tête', () => {
    expect(lireListeGerants('Centre;E-mail\nRoanne;a@x.fr')).toEqual([
      { centre: 'Roanne', email: 'a@x.fr' },
    ]);
  });
  it('garde une ligne sans e-mail pour la signaler plus tard', () => {
    expect(lireListeGerants('Roanne')).toEqual([{ centre: 'Roanne', email: '' }]);
  });
});
