import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { DropboxStorageService } from './dropbox';
import { creerStockage, espaceStockage } from './index';
import { LocalStorageService } from './local';
import { InMemoryStorageService } from './memoire';
import { ObjetIntrouvable, type StorageService, verifierCle } from './types';

/** Faux serveur Dropbox : n'implémente que les points d'entrée utilisés par l'adaptateur. */
function fauxDropbox() {
  const fichiers = new Map<string, Buffer>();
  const appels: string[] = [];
  let jetons = 0;
  const reponse = (corps: unknown, statut = 200, entetes: Record<string, string> = {}) =>
    new Response(
      typeof corps === 'string' || corps instanceof Uint8Array
        ? (corps as never)
        : JSON.stringify(corps),
      { status: statut, headers: entetes },
    );
  const f: typeof fetch = async (entree, init) => {
    const url = String(entree);
    const h = new Headers(init?.headers);
    appels.push(url);
    if (url.endsWith('/oauth2/token')) {
      jetons++;
      return reponse({ access_token: `jeton-${jetons}`, expires_in: 14400 });
    }
    if (h.get('authorization') === 'Bearer jeton-1' && fauxDropbox.expirer)
      return reponse('expired', 401);
    const arg = h.get('dropbox-api-arg');
    const corps = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    if (url.endsWith('/files/upload')) {
      fichiers.set(JSON.parse(arg!).path, Buffer.from(init!.body as Uint8Array));
      return reponse({});
    }
    if (url.endsWith('/files/download')) {
      const c = fichiers.get(JSON.parse(arg!).path);
      if (!c) return reponse({ error_summary: 'path/not_found/' }, 409);
      return reponse(new Uint8Array(c), 200, {
        'dropbox-api-result': JSON.stringify({ size: c.length }),
      });
    }
    if (url.endsWith('/files/get_metadata'))
      return fichiers.has(corps.path)
        ? reponse({})
        : reponse({ error_summary: 'path/not_found/' }, 409);
    if (url.endsWith('/files/delete_v2')) {
      return fichiers.delete(corps.path)
        ? reponse({})
        : reponse({ error_summary: 'path_lookup/not_found/' }, 409);
    }
    if (url.endsWith('/files/move_v2')) {
      const c = fichiers.get(corps.from_path);
      if (!c) return reponse({ error_summary: 'from_lookup/not_found/' }, 409);
      fichiers.set(corps.to_path, c);
      fichiers.delete(corps.from_path);
      return reponse({});
    }
    if (url.endsWith('/files/list_folder')) {
      const entries = [...fichiers]
        .filter(([p]) => p.startsWith(corps.path))
        .map(([p, c]) => ({
          '.tag': 'file',
          path_display: p,
          size: c.length,
          server_modified: '2026-11-28T10:00:00Z',
        }));
      return reponse({ entries, has_more: false, cursor: 'c' });
    }
    if (url.endsWith('/users/get_current_account'))
      return reponse({ account_id: 'dbid:compte-a', email: 'a@exemple.fr' });
    return reponse('inconnu', 404);
  };
  return { fetch: f, fichiers, appels };
}
fauxDropbox.expirer = false;

const cas: [string, () => Promise<{ stockage: StorageService; nettoyer?: () => Promise<void> }>][] =
  [
    ['mémoire', async () => ({ stockage: new InMemoryStorageService() })],
    [
      'disque local',
      async () => {
        const dir = await mkdtemp(join(tmpdir(), 'stockage-test-'));
        return {
          stockage: new LocalStorageService(dir),
          nettoyer: () => rm(dir, { recursive: true, force: true }),
        };
      },
    ],
    [
      'Dropbox (faux serveur)',
      async () => ({
        stockage: new DropboxStorageService({
          appKey: 'k',
          appSecret: 's',
          refreshToken: 'r',
          fetch: fauxDropbox().fetch,
        }),
      }),
    ],
  ];

const meta = (c: Buffer) => ({
  size: c.length,
  contentType: 'application/pdf',
  sha256: createHash('sha256').update(c).digest('hex'),
});
const lire = async (s: StorageService, k: string) => {
  const o = await s.get(k);
  const morceaux: Buffer[] = [];
  for await (const m of o.stream) morceaux.push(Buffer.from(m));
  return { contenu: Buffer.concat(morceaux), taille: o.size };
};

describe.each(cas)('contrat StorageService : %s', (_nom, creer) => {
  const nettoyages: (() => Promise<void>)[] = [];
  afterAll(async () => {
    for (const n of nettoyages) await n();
  });
  const nouveau = async () => {
    const { stockage, nettoyer } = await creer();
    if (nettoyer) nettoyages.push(nettoyer);
    return stockage;
  };

  it('écrit puis relit les mêmes octets', async () => {
    const s = await nouveau();
    const c = Buffer.from('%PDF-1.7 contenu de test');
    await s.put('/cockpit-nf518/ideal/dev/documents/a/b/v1', c, meta(c));
    const lu = await lire(s, '/cockpit-nf518/ideal/dev/documents/a/b/v1');
    expect(lu.contenu.equals(c)).toBe(true);
    expect(lu.taille).toBe(c.length);
    expect(await s.exists('/cockpit-nf518/ideal/dev/documents/a/b/v1')).toBe(true);
  });

  it('signale un objet absent', async () => {
    const s = await nouveau();
    expect(await s.exists('/cockpit-nf518/ideal/dev/absent')).toBe(false);
    await expect(s.get('/cockpit-nf518/ideal/dev/absent')).rejects.toBeInstanceOf(ObjetIntrouvable);
  });

  it('déplace, liste et supprime', async () => {
    const s = await nouveau();
    const c = Buffer.from('abc');
    await s.put('/cockpit-nf518/ideal/dev/x/1', c, meta(c));
    await s.move('/cockpit-nf518/ideal/dev/x/1', '/cockpit-nf518/ideal/dev/y/1');
    expect(await s.exists('/cockpit-nf518/ideal/dev/x/1')).toBe(false);
    const cles: string[] = [];
    for await (const o of s.list('/cockpit-nf518/ideal/dev/')) cles.push(o.key);
    expect(cles).toContain('/cockpit-nf518/ideal/dev/y/1');
    await s.delete('/cockpit-nf518/ideal/dev/y/1');
    expect(await s.exists('/cockpit-nf518/ideal/dev/y/1')).toBe(false);
    await s.delete('/cockpit-nf518/ideal/dev/y/1');
  });

  it('refuse les clés dangereuses', async () => {
    const s = await nouveau();
    const c = Buffer.from('x');
    for (const k of ['/../etc/passwd', '/a/../b', '//a', '/a b/c', '']) {
      await expect(s.put(k, c, meta(c))).rejects.toThrow('Clé de stockage invalide');
    }
  });
});

describe('Dropbox : jeton', () => {
  it('renouvelle le jeton sur 401 puis réussit', async () => {
    const faux = fauxDropbox();
    fauxDropbox.expirer = true;
    const s = new DropboxStorageService({
      appKey: 'k',
      appSecret: 's',
      refreshToken: 'r',
      fetch: faux.fetch,
    });
    const c = Buffer.from('x');
    await s.put('/cockpit-nf518/ideal/dev/jeton', c, meta(c));
    fauxDropbox.expirer = false;
    expect(faux.appels.filter((u) => u.endsWith('/oauth2/token')).length).toBe(2);
    expect(await s.exists('/cockpit-nf518/ideal/dev/jeton')).toBe(true);
  });
});

describe('configuration du stockage', () => {
  it('range les fichiers sous client/environnement', () => {
    expect(
      espaceStockage({
        NODE_ENV: 'production',
        CLIENT_ID: 'ideal',
        CLIENT_NOM: 'x',
        ENVIRONNEMENT: 'test',
      }),
    ).toBe('ideal/test');
    expect(espaceStockage({ NODE_ENV: 'test' })).toBe('ideal/dev');
  });
  it('prend le disque local en développement sans variables Dropbox', () => {
    expect(creerStockage({ NODE_ENV: 'development' })).toBeInstanceOf(LocalStorageService);
  });
  it('prend Dropbox quand les trois variables sont présentes', () => {
    expect(
      creerStockage({ DROPBOX_APP_KEY: 'a', DROPBOX_APP_SECRET: 'b', DROPBOX_REFRESH_TOKEN: 'c' }),
    ).toBeInstanceOf(DropboxStorageService);
  });
  it('refuse une configuration Dropbox incomplète et la production sans Dropbox', () => {
    expect(() => creerStockage({ DROPBOX_APP_KEY: 'a' })).toThrow('incomplète');
    expect(() => creerStockage({ NODE_ENV: 'production' })).toThrow('obligatoire');
  });
  it('donne le compte du jeton Dropbox', async () => {
    const s = new DropboxStorageService({
      appKey: 'k',
      appSecret: 's',
      refreshToken: 'r',
      fetch: fauxDropbox().fetch,
    });
    expect(await s.compteCourant()).toEqual({ accountId: 'dbid:compte-a', email: 'a@exemple.fr' });
  });
  it('valide les clés', () => {
    expect(() => verifierCle('/cockpit-nf518/prod/documents/x/y/v1')).not.toThrow();
  });
});
