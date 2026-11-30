import { join } from 'node:path';
import { z } from 'zod';
import { parseIdentite } from '../instance';
import { DropboxStorageService } from './dropbox';
import { LocalStorageService } from './local';
import { stockageResolu } from './resolution';
import type { StorageService } from './types';

export type { StorageService } from './types';
export { ObjetIntrouvable, StockageInactif } from './types';
export { invaliderStockage, remplacerFabriqueStockage, resoudreStockage } from './resolution';

const schemaStockage = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DROPBOX_APP_KEY: z.string().min(1).optional(),
  DROPBOX_APP_SECRET: z.string().min(1).optional(),
  DROPBOX_REFRESH_TOKEN: z.string().min(1).optional(),
});

/** Espace de stockage de l'installation dans les chemins : `<client>/<environnement>` (ex. ideal/prod). */
export function espaceStockage(source: Record<string, string | undefined> = process.env): string {
  const { clientId, environnement } = parseIdentite(source);
  return `${clientId}/${environnement}`;
}

/**
 * Dropbox si les trois variables sont présentes. Sans elles : disque local en développement, et refus
 * en production (aucun stockage « disque du serveur applicatif » en production).
 */
export function creerStockage(
  source: Record<string, string | undefined> = process.env,
): StorageService {
  const r = schemaStockage.safeParse(source);
  if (!r.success) throw new Error(`Variables de stockage invalides :\n${z.prettifyError(r.error)}`);
  const e = r.data;
  const dropbox = [e.DROPBOX_APP_KEY, e.DROPBOX_APP_SECRET, e.DROPBOX_REFRESH_TOKEN];
  if (dropbox.every(Boolean)) {
    return new DropboxStorageService({
      appKey: e.DROPBOX_APP_KEY!,
      appSecret: e.DROPBOX_APP_SECRET!,
      refreshToken: e.DROPBOX_REFRESH_TOKEN!,
    });
  }
  if (dropbox.some(Boolean)) {
    throw new Error(
      'Configuration Dropbox incomplète : DROPBOX_APP_KEY, DROPBOX_APP_SECRET et DROPBOX_REFRESH_TOKEN sont tous requis.',
    );
  }
  if (e.NODE_ENV === 'production') {
    throw new Error('En production, le stockage Dropbox est obligatoire (variables DROPBOX_*).');
  }
  return new LocalStorageService(join(process.cwd(), '.stockage-dev'));
}

/**
 * Service qui résout la configuration (réglage en base, sinon instance.env) à chaque opération, avec un cache
 * mémoire vidé par `invaliderStockage()`. Dépôts refusés quand l'administrateur a désactivé le stockage.
 */
export function getStockage(): StorageService {
  return stockageResolu;
}

/** Variables d'application Dropbox (instance.env) : nécessaires pour renouveler tout jeton, même enregistré en base. */
export function applicationDropbox(
  source: Record<string, string | undefined> = process.env,
): { appKey: string; appSecret: string } | null {
  const r = schemaStockage.safeParse(source);
  if (!r.success || !r.data.DROPBOX_APP_KEY || !r.data.DROPBOX_APP_SECRET) return null;
  return { appKey: r.data.DROPBOX_APP_KEY, appSecret: r.data.DROPBOX_APP_SECRET };
}

/** Vrai si instance.env fournit un jeton Dropbox complet (jeton de secours du serveur). */
export function jetonServeurPresent(source: Record<string, string | undefined> = process.env) {
  return !!applicationDropbox(source) && !!source.DROPBOX_REFRESH_TOKEN;
}
