import { describe, expect, it } from 'vitest';
import type { Acteur } from '../droits';
import { clauseListe } from './liste-centres';

const base = { id: 'u', actif: true, affectations: [] };
const siege: Acteur = { ...base, roleGlobal: 'SIEGE_QUALITE' };
const regional: Acteur = { ...base, roleGlobal: 'DIRECTEUR_REGIONAL', regionId: 'r1' };

describe('clauseListe', () => {
  it('garde le périmètre du directeur régional quel que soit le filtre demandé', () => {
    const c = clauseListe(regional, 'FICHE_CENTRE', { regionId: 'r2' });
    expect(JSON.stringify(c)).toContain('"regionId":"r1"');
    expect(JSON.stringify(c)).toContain('"type":"SUCCURSALE"');
    expect(JSON.stringify(c)).toContain('"regionId":"r2"');
  });

  it('ne laisse rien passer sans droit', () => {
    const gerant: Acteur = { ...base, affectations: [{ centreId: 'c1', role: 'GERANT' }] };
    expect(JSON.stringify(clauseListe(gerant, 'FICHE_CENTRE', {}))).toContain('"in":[]');
  });

  it('ignore une recherche vide et exclut toujours les centres inactifs', () => {
    const c = JSON.stringify(clauseListe(siege, 'FICHE_CENTRE', { recherche: '   ' }));
    expect(c).not.toContain('contains');
    expect(c).toContain('"actif":true');
  });
});
