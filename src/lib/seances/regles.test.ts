import { describe, expect, it } from 'vitest';
import { champsManquants, controlerNote } from './regles';

describe('note libre sans identité', () => {
  it.each([
    'Le patient est content',
    'Séance faite, réglage des aigus',
    'Appareil bien toléré depuis 3 mois',
  ])('accepte « %s »', (t) => expect(controlerNote(t).ok).toBe(true));

  it.each([
    'Mme Dupont est satisfaite',
    'Voir avec Monsieur Martin',
    'Dr Lefèvre informé',
    'née le 12/03/1950',
    'Rappeler le 12/03/2027',
    'écrire à jean@exemple.fr',
    'tel 06 12 34 56 78',
  ])('refuse « %s »', (t) => expect(controlerNote(t).ok).toBe(false));
});

describe('champs à renseigner pour valider', () => {
  it('exige date, évolution, ressenti et confirmation pour une séance réalisée', () => {
    expect(champsManquants({ realisee: true, confirmeSansNomPatient: false })).toHaveLength(4);
    expect(
      champsManquants({
        realisee: true,
        dateRealisee: new Date(),
        evolution: 'STABLE',
        satisfaction: 'SATISFAIT',
        confirmeSansNomPatient: true,
      }),
    ).toEqual([]);
  });
  it('n’exige que la confirmation pour une séance non réalisée', () => {
    expect(champsManquants({ realisee: false, confirmeSansNomPatient: true })).toEqual([]);
    expect(champsManquants({ realisee: false, confirmeSansNomPatient: false })).toHaveLength(1);
  });
});
