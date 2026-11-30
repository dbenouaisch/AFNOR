import { expurger } from '../courrier/expurger';
import { getDb } from '../db';
import { lireReglage } from '../reglages/depot';
import { validerReglagesDropbox } from '../reglages/dropbox';
import { racineEspace } from './cles';
import { DropboxStorageService } from './dropbox';
import { applicationDropbox, creerStockage, espaceStockage } from './index';
import { type MetaObjet, StockageInactif, type StorageService } from './types';

// Résolution de la configuration du stockage, sur le modèle de la messagerie (courrier/resolution.ts) :
// réglage en base d'abord ; s'il existe et qu'il est défaillant, l'opération échoue (pas de repli silencieux sur
// instance.env, qui écrirait les preuves ailleurs). Sans ligne : variables d'environnement.

/** `jeton` : jeton de renouvellement enregistré en base, ou `null` pour la configuration de instance.env. */
export type FabriqueStockage = (jeton: string | null) => StorageService;

const fabriqueParDefaut: FabriqueStockage = (jeton) => {
  if (jeton === null) return creerStockage();
  const app = applicationDropbox();
  if (!app) {
    throw new Error(
      'DROPBOX_APP_KEY et DROPBOX_APP_SECRET sont requis dans instance.env pour utiliser le compte Dropbox connecté.',
    );
  }
  return new DropboxStorageService({ ...app, refreshToken: jeton });
};

let fabrique: FabriqueStockage = fabriqueParDefaut;

/** Tests uniquement : remplace la fabrique (sans argument, la rétablit). */
export function remplacerFabriqueStockage(f?: FabriqueStockage): void {
  fabrique = f ?? fabriqueParDefaut;
  invaliderStockage();
}

export interface StockageResout {
  service: StorageService;
  actif: boolean;
  /** Jeton en base, pour l'expurger des messages d'erreur. */
  jeton: string | null;
}
let cache: Promise<StockageResout> | undefined;

export function invaliderStockage(): void {
  cache = undefined;
}

const ADMIN = '(Administration > Intégrations et stockage)';

async function resoudre(): Promise<StockageResout> {
  const l = await lireReglage<unknown>(getDb(), 'dropbox');
  if (l.etat === 'absent') return { service: fabrique(null), actif: true, jeton: null };
  if (l.etat === 'a_redefinir') {
    throw new Error(`Le jeton Dropbox enregistré est illisible : reconnectez Dropbox ${ADMIN}.`);
  }
  let r;
  try {
    r = validerReglagesDropbox(l.valeur);
  } catch {
    throw new Error(`Les réglages Dropbox enregistrés sont invalides ${ADMIN}.`);
  }
  // Ligne sans jeton : réglages (sous-dossier, actif) appliqués au jeton de instance.env.
  return { service: fabrique(l.secret), actif: r.actif, jeton: l.secret };
}

/** Configuration courante (cache). Ne vérifie pas l'interrupteur Actif : la sonde l'utilise. */
export function resoudreStockage(): Promise<StockageResout> {
  const demande = (cache ??= resoudre());
  // Une résolution en échec ne reste pas en cache : la correction par l'administrateur serait ignorée.
  demande.catch(() => {
    if (cache === demande) invaliderStockage();
  });
  return demande;
}

/** Aucune écriture hors de `/cockpit-nf518/<client>/<environnement>/`. */
function verifierEspace(key: string): void {
  if (!key.startsWith(racineEspace(espaceStockage()))) {
    throw new Error('Clé de stockage hors de l’espace de l’installation.');
  }
}

async function executer<T>(op: (r: StockageResout) => Promise<T>): Promise<T> {
  const r = await resoudreStockage();
  try {
    return await op(r);
  } catch (e) {
    // Toujours expurgé (jeton brut, base64, encodé URL) dès qu'un jeton en base est utilisé.
    if (r.jeton) {
      if (e instanceof Error) {
        const propre = expurger(e.message, r.jeton);
        if (propre !== e.message) throw new Error(propre);
        throw e;
      }
      throw new Error(expurger(String(e), r.jeton));
    }
    throw e;
  }
}

class StockageResolu implements StorageService {
  async put(key: string, body: Buffer, meta: MetaObjet) {
    verifierEspace(key);
    return executer((r) => {
      if (!r.actif) throw new StockageInactif();
      return r.service.put(key, body, meta);
    });
  }
  get(key: string) {
    return executer((r) => r.service.get(key));
  }
  exists(key: string) {
    return executer((r) => r.service.exists(key));
  }
  async delete(key: string) {
    verifierEspace(key);
    return executer((r) => r.service.delete(key));
  }
  async move(from: string, to: string) {
    verifierEspace(from);
    verifierEspace(to);
    return executer((r) => {
      if (!r.actif) throw new StockageInactif();
      return r.service.move(from, to);
    });
  }
  async *list(prefix: string) {
    const r = await resoudreStockage();
    yield* r.service.list(prefix);
  }
}

export const stockageResolu: StorageService = new StockageResolu();
