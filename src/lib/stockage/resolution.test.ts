import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryStorageService } from './memoire';
import type { StorageService } from './types';

// Sans base : le réglage « dropbox » est simulé. Vérifie le cache partagé entre copies du module (actions serveur,
// route handlers et worker ont chacun leur copie dans le bundle de Next) et l'expurgation du jeton enregistré.
const JETON = 'jeton-de-renouvellement-tres-secret';
const lireReglage = vi.fn();
vi.mock('../db', () => ({ getDb: () => ({}) }));
vi.mock('../reglages/depot', () => ({ lireReglage: (...a: unknown[]) => lireReglage(...a) }));

type Module = typeof import('./resolution');
const charger = async (): Promise<Module> => {
  vi.resetModules();
  return import('./resolution');
};

function enEchec(message: string): StorageService {
  const s = new InMemoryStorageService();
  const echoue = () => Promise.reject(new Error(message));
  return Object.assign(s, {
    put: echoue,
    get: echoue,
    // eslint-disable-next-line require-yield
    async *list() {
      throw new Error(message);
    },
  });
}

describe('résolution du stockage', () => {
  let m: Module;
  beforeEach(async () => {
    lireReglage.mockReset();
    lireReglage.mockResolvedValue({
      etat: 'present',
      valeur: {
        accountId: 'a',
        compteEmail: 'c@exemple.fr',
        sousDossier: '',
        actif: false,
        dernierTest: null,
      },
      secret: JETON,
      modifieLe: new Date(),
    });
    m = await charger();
  });
  afterEach(() => m.remplacerFabriqueStockage());

  it('le cache est partagé par toutes les copies du module (globalThis)', async () => {
    const fabrique = vi.fn(() => new InMemoryStorageService());
    m.remplacerFabriqueStockage(fabrique);
    const r1 = await m.resoudreStockage();
    const autre = await charger();
    expect(await autre.resoudreStockage()).toBe(r1);
    expect(fabrique).toHaveBeenCalledTimes(1);
    autre.invaliderStockage();
    expect(await m.resoudreStockage()).not.toBe(r1);
  });

  it('list() expurge le jeton enregistré des erreurs', async () => {
    m.remplacerFabriqueStockage(() => enEchec(`refus pour ${JETON}`));
    const parcourir = async () => {
      for await (const o of m.stockageResolu.list('/cockpit-nf518/')) void o;
    };
    await expect(parcourir()).rejects.toThrow('refus pour ***');
  });

  it('stockageEffectif : ignore l’interrupteur Actif et expurge les erreurs', async () => {
    m.remplacerFabriqueStockage(() => new InMemoryStorageService());
    const s = await m.stockageEffectif();
    const meta = { size: 1, contentType: 'text/plain', sha256: 'x' };
    await s.put('/cockpit-nf518/a/test/x', Buffer.from('a'), meta);
    expect(await s.exists('/cockpit-nf518/a/test/x')).toBe(true);

    m.remplacerFabriqueStockage(() => enEchec(`refus pour ${JETON}`));
    const e = await m.stockageEffectif();
    await expect(e.put('/cockpit-nf518/a/test/x', Buffer.from('a'), meta)).rejects.toThrow(
      'refus pour ***',
    );
    const parcourir = async () => {
      for await (const o of e.list('/')) void o;
    };
    await expect(parcourir()).rejects.toThrow('refus pour ***');
  });
});
