import { describe, expect, it } from 'vitest';
import {
  VALIDITE_INVITATION_JOURS,
  dateExpiration,
  empreinteJeton,
  genererJeton,
  statutEffectif,
} from './jeton-invitation';

describe('jeton d’invitation', () => {
  it('génère des jetons longs et différents', () => {
    const a = genererJeton();
    expect(a.length).toBeGreaterThanOrEqual(40);
    expect(a).not.toBe(genererJeton());
  });

  it('stocke une empreinte, jamais le jeton', () => {
    const j = genererJeton();
    expect(empreinteJeton(j)).toHaveLength(64);
    expect(empreinteJeton(j)).not.toContain(j);
    expect(empreinteJeton(j)).toBe(empreinteJeton(j));
  });

  it('expire après le délai prévu', () => {
    const debut = new Date('2026-01-01T00:00:00Z');
    const fin = dateExpiration(debut);
    expect(fin.getTime() - debut.getTime()).toBe(VALIDITE_INVITATION_JOURS * 86400000);
  });

  it('déduit « expirée » de la date, seulement pour une invitation envoyée', () => {
    const passe = new Date('2026-01-01T00:00:00Z');
    const apres = new Date('2026-01-02T00:00:00Z');
    expect(statutEffectif({ statut: 'ENVOYEE', expireLe: passe }, apres)).toBe('EXPIREE');
    expect(statutEffectif({ statut: 'ENVOYEE', expireLe: apres }, passe)).toBe('ENVOYEE');
    expect(statutEffectif({ statut: 'ACCEPTEE', expireLe: passe }, apres)).toBe('ACCEPTEE');
    expect(statutEffectif({ statut: 'ANNULEE', expireLe: passe }, apres)).toBe('ANNULEE');
  });
});
