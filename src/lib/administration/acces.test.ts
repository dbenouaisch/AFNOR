import { describe, expect, it } from 'vitest';
import type { Acteur, RoleCentre, RoleGlobal } from '../droits';
import { entreesAdministration } from './acces';

const global = (r: RoleGlobal): Acteur => ({
  id: 'u',
  actif: true,
  roleGlobal: r,
  affectations: [],
});
const centre = (r: RoleCentre): Acteur => ({
  id: 'u',
  actif: true,
  affectations: [{ centreId: 'c', role: r }],
});
const ids = (a: Acteur) => entreesAdministration(a).map((e) => e.id);

describe('entrées de la page Administration, selon les droits', () => {
  it('l’administrateur voit tout ce qui se gère', () => {
    expect(ids(global('ADMIN'))).toEqual(
      expect.arrayContaining([
        'comptes-siege',
        'gerants',
        'referentiel',
        'journal',
        'imports',
        'securite',
      ]),
    );
  });
  it('le siège qualité gère les gérants mais pas les comptes du siège', () => {
    const i = ids(global('SIEGE_QUALITE'));
    expect(i).toContain('gerants');
    expect(i).not.toContain('comptes-siege');
    expect(i).not.toContain('referentiel');
  });
  it('l’admin et le siège qualité ont le référentiel des franchisés, pas le gérant', () => {
    expect(ids(global('ADMIN'))).toContain('franchises');
    expect(ids(global('SIEGE_QUALITE'))).toContain('franchises');
    expect(ids(centre('GERANT'))).not.toContain('franchises');
  });
  it('le gérant gère son équipe, rien d’autre', () => {
    expect(ids(centre('GERANT'))).toEqual(['equipe', 'securite']);
  });
  it('le collaborateur n’a que la sécurité de son compte', () => {
    expect(ids(centre('COLLABORATEUR'))).toEqual(['securite']);
  });
  it('un compte inactif n’a rien', () => {
    expect(entreesAdministration({ ...global('ADMIN'), actif: false })).toEqual([]);
  });
});
