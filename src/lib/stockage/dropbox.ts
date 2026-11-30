import { Readable } from 'node:stream';
import {
  type MetaObjet,
  ObjetIntrouvable,
  type ObjetStocke,
  type StorageService,
  verifierCle,
} from './types';

export interface ConfigDropbox {
  appKey: string;
  appSecret: string;
  refreshToken: string;
  /** Injectable pour les tests ; `fetch` global par défaut. */
  fetch?: typeof fetch;
}

const API = 'https://api.dropboxapi.com';
const CONTENU = 'https://content.dropboxapi.com';

export class ErreurDropbox extends Error {
  constructor(
    readonly statut: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Stockage Dropbox : un compte applicatif unique, jeton de rafraîchissement, aucun lien donné au navigateur.
 * Dropbox ne conserve pas le type MIME : `get` renvoie `application/octet-stream`, le type vient de la base.
 */
export class DropboxStorageService implements StorageService {
  private readonly http: typeof fetch;
  private jeton?: { valeur: string; expireA: number };

  constructor(private readonly config: ConfigDropbox) {
    this.http = config.fetch ?? fetch;
  }

  private async accessToken(force = false): Promise<string> {
    if (!force && this.jeton && this.jeton.expireA > Date.now() + 60_000) return this.jeton.valeur;
    const r = await this.http(`${API}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: this.config.refreshToken,
        client_id: this.config.appKey,
        client_secret: this.config.appSecret,
      }),
    });
    if (!r.ok) throw new ErreurDropbox(r.status, 'Authentification Dropbox refusée.');
    const j = (await r.json()) as { access_token: string; expires_in: number };
    this.jeton = { valeur: j.access_token, expireA: Date.now() + j.expires_in * 1000 };
    return this.jeton.valeur;
  }

  /** Appel avec un renouvellement du jeton sur 401 et une nouvelle tentative sur 429. */
  private async appeler(url: string, init: (jeton: string) => RequestInit): Promise<Response> {
    let jeton = await this.accessToken();
    for (let essai = 0; essai < 3; essai++) {
      const r = await this.http(url, init(jeton));
      if (r.status === 401 && essai === 0) {
        jeton = await this.accessToken(true);
        continue;
      }
      if (r.status === 429) {
        const attente = Number(r.headers.get('retry-after') ?? '1');
        await new Promise((ok) => setTimeout(ok, Math.min(attente, 5) * 1000));
        continue;
      }
      return r;
    }
    throw new ErreurDropbox(429, 'Dropbox limite le débit des requêtes.');
  }

  private json(url: string, corps: unknown) {
    return this.appeler(`${API}/2/${url}`, (jeton) => ({
      method: 'POST',
      headers: { Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(corps),
    }));
  }

  private static chemin(key: string): string {
    verifierCle(key);
    return key.startsWith('/') ? key : `/${key}`;
  }

  private static async erreur(r: Response, key?: string): Promise<never> {
    const texte = await r.text().catch(() => '');
    if (r.status === 409 && /not_found/.test(texte) && key) throw new ObjetIntrouvable(key);
    throw new ErreurDropbox(r.status, `Erreur Dropbox ${r.status}`);
  }

  // Dropbox ne conserve ni le type MIME ni l'empreinte : la base les garde.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async put(key: string, body: Buffer, _meta: MetaObjet) {
    const path = DropboxStorageService.chemin(key);
    const r = await this.appeler(`${CONTENU}/2/files/upload`, (jeton) => ({
      method: 'POST',
      headers: {
        Authorization: `Bearer ${jeton}`,
        'Content-Type': 'application/octet-stream',
        'Dropbox-API-Arg': JSON.stringify({
          path,
          mode: 'overwrite',
          mute: true,
          autorename: false,
        }),
      },
      body: new Uint8Array(body),
    }));
    if (!r.ok) await DropboxStorageService.erreur(r);
    return { key };
  }

  async get(key: string): Promise<ObjetStocke> {
    const path = DropboxStorageService.chemin(key);
    const r = await this.appeler(`${CONTENU}/2/files/download`, (jeton) => ({
      method: 'POST',
      headers: { Authorization: `Bearer ${jeton}`, 'Dropbox-API-Arg': JSON.stringify({ path }) },
    }));
    if (!r.ok || !r.body) await DropboxStorageService.erreur(r, key);
    const resultat = JSON.parse(r.headers.get('dropbox-api-result') ?? '{}') as { size?: number };
    return {
      stream: Readable.fromWeb(r.body as never),
      size: resultat.size ?? Number(r.headers.get('content-length') ?? 0),
      contentType: 'application/octet-stream',
    };
  }

  async exists(key: string) {
    const r = await this.json('files/get_metadata', { path: DropboxStorageService.chemin(key) });
    if (r.ok) return true;
    if (r.status === 409) return false;
    return DropboxStorageService.erreur(r);
  }

  /** Compte Dropbox du jeton : sert à vérifier qu'un jeton pointe toujours vers le compte des documents. */
  async compteCourant(): Promise<{ accountId: string; email: string }> {
    const r = await this.json('users/get_current_account', null);
    if (!r.ok) return DropboxStorageService.erreur(r);
    const j = (await r.json()) as { account_id: string; email: string };
    return { accountId: j.account_id, email: j.email };
  }

  async delete(key: string) {
    const r = await this.json('files/delete_v2', { path: DropboxStorageService.chemin(key) });
    if (!r.ok && r.status !== 409) await DropboxStorageService.erreur(r);
  }

  async move(from: string, to: string) {
    const r = await this.json('files/move_v2', {
      from_path: DropboxStorageService.chemin(from),
      to_path: DropboxStorageService.chemin(to),
      autorename: false,
    });
    if (!r.ok) await DropboxStorageService.erreur(r, from);
  }

  async *list(prefix: string) {
    const dossier = prefix.endsWith('/') ? prefix.slice(0, -1) : prefix;
    let r = await this.json('files/list_folder', {
      path: dossier === '' ? '' : DropboxStorageService.chemin(dossier),
      recursive: true,
    });
    for (;;) {
      if (!r.ok) {
        if (r.status === 409) return;
        await DropboxStorageService.erreur(r);
      }
      const j = (await r.json()) as {
        entries: {
          '.tag': string;
          path_display: string;
          size?: number;
          server_modified?: string;
        }[];
        has_more: boolean;
        cursor: string;
      };
      for (const e of j.entries) {
        if (e['.tag'] === 'file') {
          yield {
            key: e.path_display,
            size: e.size ?? 0,
            modifiedAt: new Date(e.server_modified ?? 0),
          };
        }
      }
      if (!j.has_more) return;
      r = await this.json('files/list_folder/continue', { cursor: j.cursor });
    }
  }
}
