import { Readable } from 'node:stream';
import {
  type MetaObjet,
  ObjetIntrouvable,
  type ObjetStocke,
  type StorageService,
  verifierCle,
} from './types';

/** Stockage en mémoire : tests unitaires uniquement. */
export class InMemoryStorageService implements StorageService {
  private readonly objets = new Map<string, { corps: Buffer; meta: MetaObjet; le: Date }>();

  async put(key: string, body: Buffer, meta: MetaObjet) {
    verifierCle(key);
    this.objets.set(key, { corps: Buffer.from(body), meta, le: new Date() });
    return { key };
  }

  async get(key: string): Promise<ObjetStocke> {
    const o = this.objets.get(key);
    if (!o) throw new ObjetIntrouvable(key);
    return {
      stream: Readable.from([o.corps]),
      size: o.corps.length,
      contentType: o.meta.contentType,
    };
  }

  async exists(key: string) {
    return this.objets.has(key);
  }

  async delete(key: string) {
    this.objets.delete(key);
  }

  async move(from: string, to: string) {
    verifierCle(to);
    const o = this.objets.get(from);
    if (!o) throw new ObjetIntrouvable(from);
    this.objets.set(to, o);
    this.objets.delete(from);
  }

  async *list(prefix: string) {
    for (const [key, o] of this.objets) {
      if (key.startsWith(prefix)) yield { key, size: o.corps.length, modifiedAt: o.le };
    }
  }
}
