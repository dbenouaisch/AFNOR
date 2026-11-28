import { describe, expect, it } from 'vitest';
import { constatDepuisScore, TransitionAuditInterdite, verifierTransition } from './regles';

const SEUILS = { aPrioriser: 70, bienParti: 90 };

describe('cycle de vie d’un audit', () => {
  it('autorise Planifié → En cours → Clôturé et Planifié → Annulé', () => {
    expect(() => verifierTransition('PLANIFIE', 'EN_COURS')).not.toThrow();
    expect(() => verifierTransition('EN_COURS', 'CLOTURE')).not.toThrow();
    expect(() => verifierTransition('PLANIFIE', 'ANNULE')).not.toThrow();
  });

  it.each([
    ['PLANIFIE', 'CLOTURE'],
    ['EN_COURS', 'ANNULE'],
    ['EN_COURS', 'PLANIFIE'],
    ['CLOTURE', 'EN_COURS'],
    ['ANNULE', 'PLANIFIE'],
  ] as const)('refuse %s → %s', (de, vers) => {
    expect(() => verifierTransition(de, vers)).toThrow(TransitionAuditInterdite);
  });
});

describe('constat pré-rempli depuis le score', () => {
  it('suit le barème unique', () => {
    expect(constatDepuisScore(95, SEUILS).statut).toBe('CONFORME');
    expect(constatDepuisScore(90, SEUILS).statut).toBe('CONFORME');
    expect(constatDepuisScore(75, SEUILS).statut).toBe('A_SURVEILLER');
    expect(constatDepuisScore(45, SEUILS).statut).toBe('ECART');
  });
  it('laisse « à traiter » sans score', () => {
    expect(constatDepuisScore(null, SEUILS)).toEqual({ statut: 'A_TRAITER', origine: null });
  });
  it('mentionne le score sans donnée de patient', () => {
    expect(constatDepuisScore(45, SEUILS).origine).toBe("Score de l'engagement : 45 %");
  });
});
