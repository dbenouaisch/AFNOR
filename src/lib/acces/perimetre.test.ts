import { describe, expect, it } from 'vitest';
import { clauseCentres } from './perimetre';

describe('clauseCentres', () => {
  it('ne filtre pas pour tout le réseau', () => {
    expect(clauseCentres({ type: 'TOUS', conditionnel: false })).toEqual({});
  });
  it('limite aux succursales de la région', () => {
    expect(clauseCentres({ type: 'REGION', regionId: 'r1' })).toEqual({
      regionId: 'r1',
      type: 'SUCCURSALE',
    });
  });
  it('limite à la liste des centres', () => {
    expect(clauseCentres({ type: 'CENTRES', centreIds: ['a', 'b'], conditionnel: false })).toEqual({
      id: { in: ['a', 'b'] },
    });
  });
  it('ne renvoie jamais rien quand il n’y a aucun droit (et non « tout »)', () => {
    expect(clauseCentres({ type: 'AUCUN' })).toEqual({ id: { in: [] } });
  });
});
