import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ acteur: null as Record<string, unknown> | null }));

vi.mock('@/lib/auth/session', () => ({ sessionBrute: async () => session.acteur }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));
vi.mock('../connexion/actions', () => ({ deconnecter: async () => {} }));
vi.mock('./formulaires', () => ({
  ActivationMfa: () => <p>activation</p>,
  DesactivationMfa: () => <p>desactivation</p>,
  ChangementMotDePasse: () => <p>mot de passe</p>,
}));

import PageSecurite from './page';

const rendre = async () =>
  renderToStaticMarkup(await PageSecurite({ searchParams: Promise.resolve({}) }));

describe('page Sécurité du compte', () => {
  beforeEach(() => {
    // Le .env de développement peut désactiver le double facteur (MFA_OBLIGATOIRE=0) : le test l'impose.
    vi.stubEnv('MFA_OBLIGATOIRE', '1');
    session.acteur = {
      id: 'u1',
      roleGlobal: 'SIEGE_QUALITE',
      mfaActif: false,
      changerMotDePasseRequis: false,
      affectations: [],
    };
  });

  it('propose de se déconnecter, même quand le double facteur bloque l’accès', async () => {
    const html = await rendre();
    expect(html).toContain('Votre rôle impose la vérification en deux étapes');
    expect(html).toMatch(/<form[^>]*>.*Se déconnecter.*<\/form>/s);
  });

  it('renvoie vers la connexion sans session', async () => {
    session.acteur = null;
    await expect(rendre()).rejects.toThrow('redirect:/connexion');
  });
});
