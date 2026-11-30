import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CourrierMemoire } from './memoire';

// Sans base : le réglage « messagerie » est simulé. Le cache doit être partagé par toutes les copies du module
// (actions serveur, route handlers et worker ont chacun la leur dans le bundle de Next).
const lireReglage = vi.fn();
vi.mock('../db', () => ({ getDb: () => ({}) }));
vi.mock('../reglages/depot', () => ({ lireReglage: (...a: unknown[]) => lireReglage(...a) }));

type Module = typeof import('./resolution');
const charger = async (): Promise<Module> => {
  vi.resetModules();
  return import('./resolution');
};

const courrier = { a: 'x@exemple.fr', objet: 'o', texte: 't', html: '<p>t</p>' };

describe('résolution de la messagerie', () => {
  beforeEach(() => {
    lireReglage.mockReset();
    lireReglage.mockResolvedValue({
      etat: 'present',
      valeur: {
        hote: 'smtp.exemple.fr',
        port: 587,
        chiffrement: 'STARTTLS',
        identifiant: '',
        adresseExpediteur: 'no-reply@exemple.fr',
        nomExpediteur: 'Cockpit',
        adresseReponse: null,
      },
      secret: null,
      modifieLe: new Date(),
    });
  });

  it('le cache est partagé par toutes les copies du module (globalThis)', async () => {
    const m = await charger();
    const fabrique = vi.fn(() => new CourrierMemoire());
    m.remplacerFabriqueSmtp(fabrique);
    await m.courrierResolu.envoyer(courrier);
    const autre = await charger();
    await autre.courrierResolu.envoyer(courrier);
    expect(fabrique).toHaveBeenCalledTimes(1);
    expect(lireReglage).toHaveBeenCalledTimes(1);
    autre.invaliderCourrier();
    await m.courrierResolu.envoyer(courrier);
    expect(lireReglage).toHaveBeenCalledTimes(2);
    m.remplacerFabriqueSmtp();
  });
});
