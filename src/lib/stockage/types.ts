import type { Readable } from 'node:stream';

export interface MetaObjet {
  size: number;
  contentType: string;
  sha256: string;
}

export interface ObjetStocke {
  stream: Readable;
  size: number;
  contentType: string;
}

/**
 * Stockage des octets des documents. La base garde les métadonnées et les droits ; le stockage ne voit
 * que des clés opaques. Un contenu est donné en `Buffer` (les preuves sont limitées à 25 Mo).
 */
export interface StorageService {
  put(key: string, body: Buffer, meta: MetaObjet): Promise<{ key: string }>;
  get(key: string): Promise<ObjetStocke>;
  exists(key: string): Promise<boolean>;
  /** Réservé aux purges de rétention et au nettoyage d'un dépôt dont l'écriture en base a échoué. */
  delete(key: string): Promise<void>;
  move(from: string, to: string): Promise<void>;
  list(prefix: string): AsyncIterable<{ key: string; size: number; modifiedAt: Date }>;
}

export class ObjetIntrouvable extends Error {
  constructor(readonly key: string) {
    super('Objet introuvable dans le stockage.');
  }
}

/** Refuse toute clé qui pourrait sortir de l'arborescence (dossier local) ou ressembler à un chemin système. */
export function verifierCle(key: string): void {
  if (
    !/^\/?[A-Za-z0-9][A-Za-z0-9._\-/]*$/.test(key) ||
    key.split('/').includes('..') ||
    key.includes('//')
  ) {
    throw new Error('Clé de stockage invalide.');
  }
}

/** Dépôts désactivés par l'administrateur (Administration > Intégrations et stockage) ; la lecture reste permise. */
export class StockageInactif extends Error {
  constructor() {
    super(
      'Le dépôt de documents est désactivé par l’administrateur de l’installation (Administration > Intégrations et stockage). Les documents déjà déposés restent consultables.',
    );
  }
}
