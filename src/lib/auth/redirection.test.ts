import { describe, expect, it } from 'vitest';
import type { Acteur } from '../droits';
import { destinationApresConnexion, libelleRole } from './redirection';

const base: Acteur = { id: 'u', actif: true, affectations: [] };

describe('destinationApresConnexion', () => {
  it('envoie le siège qualité, le contrôleur et les autres rôles globaux au cockpit réseau', () => {
    for (const roleGlobal of [
      'SIEGE_QUALITE',
      'CONTROLEUR',
      'REFERENT_QUALITE',
      'DIRECTEUR_REGIONAL',
      'ADMIN',
    ] as const) {
      expect(destinationApresConnexion({ ...base, roleGlobal })).toBe('/reseau');
    }
  });

  it('envoie un gérant à la liste de ses centres, même s’il n’en a qu’un', () => {
    const un = { ...base, affectations: [{ centreId: 'c1', role: 'GERANT' as const }] };
    expect(destinationApresConnexion(un)).toBe('/mes-centres');
  });

  it('envoie un responsable directement à son centre', () => {
    const r = { ...base, affectations: [{ centreId: 'c9', role: 'RESPONSABLE' as const }] };
    expect(destinationApresConnexion(r)).toBe('/centres/c9');
  });

  it('envoie un collaborateur à son centre', () => {
    const c = { ...base, affectations: [{ centreId: 'c3', role: 'COLLABORATEUR' as const }] };
    expect(destinationApresConnexion(c)).toBe('/centres/c3');
  });

  it('envoie un utilisateur sans rôle à la page d’accès refusé', () => {
    expect(destinationApresConnexion(base)).toBe('/acces-refuse');
  });
});

describe('libelleRole', () => {
  it('décrit chaque profil', () => {
    expect(libelleRole({ ...base, roleGlobal: 'CONTROLEUR' })).toBe('Contrôleur');
    expect(
      libelleRole({
        ...base,
        affectations: [
          { centreId: 'a', role: 'GERANT' },
          { centreId: 'b', role: 'GERANT' },
        ],
      }),
    ).toBe('Franchisé · 2 centres');
    expect(libelleRole({ ...base, affectations: [{ centreId: 'a', role: 'RESPONSABLE' }] })).toBe(
      'Responsable de centre',
    );
    expect(libelleRole(base)).toBe('Sans accès');
  });
});
