import { describe, expect, it } from 'vitest';
import { estEnRetard, TransitionActionInterdite, verifierTransitionAction } from './regles';

describe('cycle de vie d’une action', () => {
  it('autorise les enchaînements du SPEC 4.1', () => {
    for (const [a, b] of [
      ['OUVERTE', 'EN_COURS'],
      ['OUVERTE', 'CLOTUREE'],
      ['EN_COURS', 'CLOTUREE'],
      ['CLOTUREE', 'OUVERTE'],
      ['OUVERTE', 'ANNULEE'],
      ['EN_COURS', 'ANNULEE'],
    ] as const) {
      expect(() => verifierTransitionAction(a, b)).not.toThrow();
    }
  });
  it.each([
    ['CLOTUREE', 'EN_COURS'],
    ['CLOTUREE', 'ANNULEE'],
    ['ANNULEE', 'OUVERTE'],
    ['EN_COURS', 'OUVERTE'],
  ] as const)('refuse %s → %s', (a, b) => {
    expect(() => verifierTransitionAction(a, b)).toThrow(TransitionActionInterdite);
  });
});

describe('retard dérivé', () => {
  const auj = new Date('2026-12-10T15:00:00Z');
  it('est en retard seulement si l’échéance est passée et l’action non terminée', () => {
    expect(estEnRetard({ statut: 'OUVERTE', echeance: new Date('2026-12-09') }, auj)).toBe(true);
    expect(estEnRetard({ statut: 'OUVERTE', echeance: new Date('2026-12-10') }, auj)).toBe(false);
    expect(estEnRetard({ statut: 'CLOTUREE', echeance: new Date('2026-12-01') }, auj)).toBe(false);
    expect(estEnRetard({ statut: 'ANNULEE', echeance: new Date('2026-12-01') }, auj)).toBe(false);
  });
});
