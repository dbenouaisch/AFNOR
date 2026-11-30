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
// Cache sur globalThis (comme le client Prisma, db.ts) : Next.js embarque une copie de ce module par bundle
// (actions serveur, route handlers) ; une invalidation après enregistrement doit les atteindre toutes.
const partage = globalThis as unknown as { cacheStockage?: Promise<StockageResout> };

export function invaliderStockage(): void {
  partage.cacheStockage = undefined;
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
  const demande = (partage.cacheStockage ??= resoudre());
  // Une résolution en échec ne reste pas en cache : la correction par l'administrateur serait ignorée.
  demande.catch(() => {
    if (partage.cacheStockage === demande) invaliderStockage();
  });
  return demande;
}

/** Aucune écriture hors de `/cockpit-nf518/<client>/<environnement>/`. */
function verifierEspace(key: string): void {
  if (!key.startsWith(racineEspace(espaceStockage()))) {
    throw new Error('Clé de stockage hors de l’espace de l’installation.');
  }
}

/** Toujours expurgé (jeton brut, base64, encodé URL) dès qu'un jeton en base est utilisé. */
function expurgerErreur(e: unknown, jeton: string | null): unknown {
  if (!jeton) return e;
  if (e instanceof Error) {
    const propre = expurger(e.message, jeton);
    // Erreur intacte quand elle ne cite pas le jeton : ses classes (ObjetIntrouvable…) restent reconnaissables.
    return propre !== e.message ? new Error(propre) : e;
  }
  return new Error(expurger(String(e), jeton));
}

async function executer<T>(op: (r: StockageResout) => Promise<T>): Promise<T> {
  const r = await resoudreStockage();
  try {
    return await op(r);
  } catch (e) {
    throw expurgerErreur(e, r.jeton);
  }
}

async function* listerExpurge(r: StockageResout, prefix: string) {
  try {
    yield* r.service.list(prefix);
  } catch (e) {
    throw expurgerErreur(e, r.jeton);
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
    yield* listerExpurge(await resoudreStockage(), prefix);
  }
}

export const stockageResolu: StorageService = new StockageResolu();

/** Service résolu une fois, sans l'interrupteur Actif ni contrôle d'espace, erreurs expurgées du jeton en base. */
class StockageEffectif implements StorageService {
  constructor(private readonly r: StockageResout) {}
  private async op<T>(f: (s: StorageService) => Promise<T>): Promise<T> {
    try {
      return await f(this.r.service);
    } catch (e) {
      throw expurgerErreur(e, this.r.jeton);
    }
  }
  put(key: string, body: Buffer, meta: MetaObjet) {
    return this.op((s) => s.put(key, body, meta));
  }
  get(key: string) {
    return this.op((s) => s.get(key));
  }
  exists(key: string) {
    return this.op((s) => s.exists(key));
  }
  delete(key: string) {
    return this.op((s) => s.delete(key));
  }
  move(from: string, to: string) {
    return this.op((s) => s.move(from, to));
  }
  list(prefix: string) {
    return listerExpurge(this.r, prefix);
  }
}

/**
 * Compte réellement utilisé (réglage en base d'abord, sinon instance.env), même quand les dépôts sont désactivés :
 * sonde de nuit et scripts d'exploitation (stockage:verifier, stockage:vider).
 */
export async function stockageEffectif(): Promise<StorageService> {
  return new StockageEffectif(await resoudreStockage());
}
