import { createReadStream } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import {
  type MetaObjet,
  ObjetIntrouvable,
  type ObjetStocke,
  type StorageService,
  verifierCle,
} from './types';

/**
 * Stockage sur disque, pour le développement local seulement (jamais en production : SPEC 6.2).
 * Le type MIME est déduit de l'extension de la clé ; en développement, un sidecar `.meta` le conserve.
 */
export class LocalStorageService implements StorageService {
  private readonly racine: string;

  constructor(racine: string) {
    this.racine = resolve(racine);
  }

  private chemin(key: string): string {
    verifierCle(key);
    const p = resolve(join(this.racine, key));
    if (!p.startsWith(this.racine + sep)) throw new Error('Clé de stockage invalide.');
    return p;
  }

  async put(key: string, body: Buffer, meta: MetaObjet) {
    const p = this.chemin(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, body);
    await writeFile(
      `${p}.meta`,
      JSON.stringify({ contentType: meta.contentType, sha256: meta.sha256 }),
    );
    return { key };
  }

  async get(key: string): Promise<ObjetStocke> {
    const p = this.chemin(key);
    try {
      const s = await stat(p);
      const meta = await readFile(`${p}.meta`, 'utf8')
        .then((t) => JSON.parse(t) as { contentType: string })
        .catch(() => ({ contentType: 'application/octet-stream' }));
      return { stream: createReadStream(p), size: s.size, contentType: meta.contentType };
    } catch {
      throw new ObjetIntrouvable(key);
    }
  }

  async exists(key: string) {
    return stat(this.chemin(key)).then(
      () => true,
      () => false,
    );
  }

  async delete(key: string) {
    const p = this.chemin(key);
    await rm(p, { force: true });
    await rm(`${p}.meta`, { force: true });
  }

  async move(from: string, to: string) {
    const a = this.chemin(from);
    const b = this.chemin(to);
    if (!(await this.exists(from))) throw new ObjetIntrouvable(from);
    await mkdir(dirname(b), { recursive: true });
    await rename(a, b);
    await rename(`${a}.meta`, `${b}.meta`).catch(() => undefined);
  }

  async *list(prefix: string) {
    const parcourir = async function* (
      dossier: string,
      relatif: string,
    ): AsyncGenerator<{ key: string; size: number; modifiedAt: Date }> {
      const entrees = await readdir(dossier, { withFileTypes: true }).catch(() => []);
      for (const e of entrees) {
        const rel = `${relatif}/${e.name}`;
        if (e.isDirectory()) yield* parcourir(join(dossier, e.name), rel);
        else if (!e.name.endsWith('.meta')) {
          const s = await stat(join(dossier, e.name));
          yield { key: rel, size: s.size, modifiedAt: s.mtime };
        }
      }
    };
    for await (const o of parcourir(this.racine, '')) if (o.key.startsWith(prefix)) yield o;
  }
}
