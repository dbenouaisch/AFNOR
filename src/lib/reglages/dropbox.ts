import { z } from 'zod';
import type { PrismaClient } from '@/generated/prisma/client';
import { expurger } from '../courrier/expurger';
import { peut, type Acteur } from '../droits';
import { journaliser } from '../journal';
import {
  espaceStockage,
  invaliderStockage,
  jetonServeurPresent,
  resoudreStockage,
} from '../stockage';
import { DropboxStorageService } from '../stockage/dropbox';
import { sonderStockage } from '../stockage/sante';
import { ecrireReglage, effacerReglage, lireReglage } from './depot';

// Connexion Dropbox de l'installation (écran d'administration) : jeton de renouvellement chiffré en base, clé et
// secret de l'application Dropbox toujours dans instance.env. Une ligne sans jeton applique ses réglages
// (sous-dossier, actif) au jeton de instance.env. Sans ligne : instance.env seul.
//
// Verrouillage (décision du propriétaire) : dès qu'un document ou un import a un fichier, le compte Dropbox et le
// sous-dossier ne changent plus ; reconnecter le même compte (même `account_id`) reste possible.

export type ReglagesDropbox = {
  /** `account_id` Dropbox du jeton ; `''` tant qu'il n'est pas connu (jeton de instance.env jamais testé). */
  accountId: string;
  compteEmail: string;
  sousDossier: string;
  actif: boolean;
  dernierTest: { le: string; ok: boolean; message: string } | null;
};

export type EtatDropbox = {
  source: 'base' | 'serveur' | 'aucune';
  statut: 'connecte' | 'non_connecte' | 'inactif' | 'en_erreur' | 'a_redefinir';
  reglages: ReglagesDropbox | null;
  verrouille: boolean;
};

const MSG_SOUS_DOSSIER =
  'Sous-dossier invalide : lettres, chiffres, « - » et « _ », segments séparés par « / » (ni « / » au début ou à la fin, ni segment vide).';
const SOUS_DOSSIER = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/;
/** Dossiers réservés de l'espace : un sous-dossier ne doit pas se mêler aux fichiers de l'application. */
const RESERVES = ['documents', 'imports', 'sonde'];
const MSG_RESERVE =
  'Sous-dossier invalide : il ne peut pas commencer par « documents », « imports » ou « sonde » (dossiers réservés).';

function sousDossierValide(s: string): string | null {
  if (s === '') return null;
  if (s.length > 200 || !SOUS_DOSSIER.test(s)) return MSG_SOUS_DOSSIER;
  if (RESERVES.includes(s.split('/')[0]!.toLowerCase())) return MSG_RESERVE;
  return null;
}

/**
 * `''` ou segments `[A-Za-z0-9_-]+` séparés par `/`, sans dossier réservé en tête : ne peut jamais sortir de
 * l'espace de l'installation.
 */
export function validerSousDossier(s: string): string {
  const erreur = sousDossierValide(s);
  if (erreur) throw new Error(erreur);
  return s;
}

const Schema = z.object({
  accountId: z.string().max(200),
  compteEmail: z.string().max(254),
  sousDossier: z.string().refine((s) => sousDossierValide(s) === null, { error: MSG_SOUS_DOSSIER }),
  actif: z.boolean(),
  dernierTest: z
    .object({ le: z.string(), ok: z.boolean(), message: z.string().max(1000) })
    .nullable(),
});

export function validerReglagesDropbox(donnees: unknown): ReglagesDropbox {
  return Schema.parse(donnees);
}

function ancienReglage(valeur: unknown): ReglagesDropbox | null {
  const r = Schema.safeParse(valeur);
  return r.success ? r.data : null;
}

const DEFAUT: ReglagesDropbox = {
  accountId: '',
  compteEmail: '',
  sousDossier: '',
  actif: true,
  dernierTest: null,
};

/** Vrai s'il existe une version de document ou un import avec un fichier dans le stockage. */
export async function stockageUtilise(db: PrismaClient): Promise<boolean> {
  const [v, i] = await Promise.all([
    db.documentVersion.findFirst({ select: { id: true } }),
    db.import.findFirst({ where: { cleStockage: { not: null } }, select: { id: true } }),
  ]);
  return !!v || !!i;
}

/** Espace des nouveaux dépôts : `<client>/<environnement>` puis le sous-dossier réglé, toujours sous la racine. */
export async function espaceEffectif(db: PrismaClient): Promise<string> {
  const l = await lireReglage<unknown>(db, 'dropbox');
  if (l.etat === 'absent') return espaceStockage();
  const r = ancienReglage(l.valeur);
  if (!r) {
    throw new Error(
      'Les réglages Dropbox enregistrés sont invalides (Administration > Intégrations et stockage).',
    );
  }
  return r.sousDossier ? `${espaceStockage()}/${r.sousDossier}` : espaceStockage();
}

export async function lireEtatDropbox(db: PrismaClient): Promise<EtatDropbox> {
  const verrouille = await stockageUtilise(db);
  const l = await lireReglage<unknown>(db, 'dropbox');
  const serveur = jetonServeurPresent();
  if (l.etat === 'absent') {
    return {
      source: serveur ? 'serveur' : 'aucune',
      statut: serveur ? 'connecte' : 'non_connecte',
      reglages: null,
      verrouille,
    };
  }
  const reglages = ancienReglage(l.valeur);
  if (l.etat === 'a_redefinir' || !reglages) {
    return { source: 'base', statut: 'a_redefinir', reglages, verrouille };
  }
  const source = l.secret ? 'base' : serveur ? 'serveur' : 'aucune';
  const statut =
    source === 'aucune'
      ? 'non_connecte'
      : reglages.dernierTest?.ok === false
        ? 'en_erreur'
        : !reglages.actif
          ? 'inactif'
          : 'connecte';
  return { source, statut, reglages, verrouille };
}

function exigerDroit(acteur: Acteur): void {
  if (!peut(acteur, 'ADMINISTRATION_ECRIRE')) {
    throw new Error('Vous n’avez pas le droit de modifier la connexion Dropbox.');
  }
}

async function journal(
  db: PrismaClient,
  acteur: Acteur,
  action: string,
  apres: Record<string, string | boolean | string[]>,
) {
  await journaliser(db, {
    utilisateurId: acteur.id,
    action,
    entite: 'Reglage',
    entiteId: 'dropbox',
    apres,
  });
}

const Connexion = z.object({
  jeton: z.string().min(1).max(4000),
  accountId: z.string().min(1).max(200),
  compteEmail: z.string().max(254),
});

/** Refus de connecter un autre compte Dropbox alors que des documents existent (verrouillage). */
export class CompteDropboxVerrouille extends Error {}

/** Enregistre le jeton obtenu par le flux OAuth. Refusé si des documents existent et que le compte change. */
export async function enregistrerConnexionDropbox(
  db: PrismaClient,
  acteur: Acteur,
  donnees: { jeton: string; accountId: string; compteEmail: string },
): Promise<void> {
  exigerDroit(acteur);
  const c = Connexion.safeParse(donnees);
  if (!c.success) throw new Error('Réponse de Dropbox incomplète : connexion non enregistrée.');
  const { jeton, accountId, compteEmail } = c.data;
  const l = await lireReglage<unknown>(db, 'dropbox');
  const ancien = l.etat === 'absent' ? null : ancienReglage(l.valeur);
  const compteEnregistre = ancien?.accountId ?? '';
  if (compteEnregistre !== accountId && (await stockageUtilise(db))) {
    throw new CompteDropboxVerrouille(
      compteEnregistre
        ? `Des documents sont déjà enregistrés dans le Dropbox ${ancien?.compteEmail || 'actuel'} : seul ce compte peut être reconnecté, pas un autre compte.`
        : 'Des documents sont déjà enregistrés et le compte Dropbox qui les contient n’est pas encore connu : lancez « Tester la connexion » avec la configuration actuelle avant de reconnecter. Connexion d’un autre compte refusée.',
    );
  }
  const champs = ['jeton'];
  if (compteEnregistre !== accountId) champs.push('accountId');
  if ((ancien?.compteEmail ?? '') !== compteEmail) champs.push('compteEmail');
  await ecrireReglage<ReglagesDropbox>(
    db,
    'dropbox',
    { ...DEFAUT, ...ancien, accountId, compteEmail, dernierTest: null },
    jeton,
    acteur.id,
  );
  await journal(db, acteur, 'DROPBOX_CONNECTE', { compte: compteEmail, champs });
  invaliderStockage();
}

/** Sous-dossier et interrupteur Actif. Le sous-dossier ne change plus dès qu'un document existe. */
export async function modifierDropbox(
  db: PrismaClient,
  acteur: Acteur,
  donnees: { sousDossier: string; actif: boolean },
): Promise<void> {
  exigerDroit(acteur);
  const sousDossier = validerSousDossier(donnees.sousDossier);
  if (typeof donnees.actif !== 'boolean') throw new Error('Valeur « actif » invalide.');
  const l = await lireReglage<unknown>(db, 'dropbox');
  const ancien = (l.etat === 'absent' ? null : ancienReglage(l.valeur)) ?? DEFAUT;
  const champs: string[] = [];
  if (ancien.sousDossier !== sousDossier) {
    if (await stockageUtilise(db)) {
      throw new Error(
        'Des documents sont déjà enregistrés : le sous-dossier Dropbox ne peut plus être modifié.',
      );
    }
    champs.push('sousDossier');
  }
  if (ancien.actif !== donnees.actif) champs.push('actif');
  // Secret `undefined` : le jeton existant est conservé tel quel (aucun jeton créé).
  await ecrireReglage<ReglagesDropbox>(
    db,
    'dropbox',
    { ...ancien, sousDossier, actif: donnees.actif },
    undefined,
    acteur.id,
  );
  await journal(db, acteur, 'DROPBOX_MODIFIE', { champs });
  invaliderStockage();
}

/**
 * Supprime le jeton enregistré en base : l'installation revient au jeton de instance.env, s'il existe.
 * Refusé dès que des documents existent : on ne sait pas, sans appel à Dropbox, si le jeton du serveur ouvre
 * le même compte ; reconnecter le même compte reste la voie pour un jeton expiré.
 */
export async function deconnecterDropbox(db: PrismaClient, acteur: Acteur): Promise<void> {
  exigerDroit(acteur);
  const l = await lireReglage<unknown>(db, 'dropbox');
  if (l.etat === 'absent' || (l.etat === 'present' && !l.secret)) {
    throw new Error('Aucun compte Dropbox n’est connecté depuis l’administration.');
  }
  if (await stockageUtilise(db)) {
    throw new Error(
      'Des documents sont déjà enregistrés dans ce Dropbox : la déconnexion couperait l’accès aux preuves. Reconnectez le même compte si le jeton a expiré.',
    );
  }
  const ancien = ancienReglage(l.valeur) ?? DEFAUT;
  await ecrireReglage<ReglagesDropbox>(
    db,
    'dropbox',
    { ...ancien, accountId: '', compteEmail: '', dernierTest: null },
    null,
    acteur.id,
  );
  await journal(db, acteur, 'DROPBOX_DECONNECTE', { champs: ['jeton'] });
  invaliderStockage();
}

/**
 * « Revenir à la configuration du serveur » : efface la ligne en base (jeton, sous-dossier, actif) ; instance.env
 * reprend la main. Refusé quand des documents existent et que la ligne désigne un compte connu : le jeton du
 * serveur pourrait ouvrir un autre compte. Toujours permis pour une ligne illisible (seule sortie possible).
 */
export async function revenirDropboxServeur(db: PrismaClient, acteur: Acteur): Promise<void> {
  exigerDroit(acteur);
  const l = await lireReglage<unknown>(db, 'dropbox');
  const r = l.etat === 'present' ? ancienReglage(l.valeur) : null;
  if (r && (r.accountId || r.sousDossier) && (await stockageUtilise(db))) {
    throw new Error(
      'Des documents sont déjà enregistrés avec ce compte Dropbox : revenir à la configuration du serveur pourrait changer de compte ou de dossier.',
    );
  }
  await effacerReglage(db, 'dropbox');
  await journal(db, acteur, 'DROPBOX_REVENU_SERVEUR', { champs: ['reglage'] });
  invaliderStockage();
}

/** Une clé de fichier déjà enregistrée (document ou import), pour vérifier qu'un jeton voit bien les preuves. */
async function cleStockageExistante(db: PrismaClient): Promise<string | null> {
  const v = await db.documentVersion.findFirst({
    orderBy: { deposeLe: 'asc' },
    select: { cleStockage: true },
  });
  if (v) return v.cleStockage;
  const i = await db.import.findFirst({
    where: { cleStockage: { not: null } },
    orderBy: { createdAt: 'asc' },
    select: { cleStockage: true },
  });
  return i?.cleStockage ?? null;
}

/**
 * « Tester la connexion » : la sonde écrit, relit et supprime un petit fichier dans l'espace effectif (même
 * quand les dépôts sont désactivés). Avec Dropbox, vérifie aussi que le jeton ouvre le compte enregistré ;
 * le compte du jeton de instance.env, encore inconnu, est mémorisé (il contient les documents existants).
 */
export async function testerDropbox(
  db: PrismaClient,
  acteur: Acteur,
): Promise<{ ok: boolean; message: string }> {
  exigerDroit(acteur);
  invaliderStockage();
  const l = await lireReglage<unknown>(db, 'dropbox');
  const ancien = l.etat === 'absent' ? DEFAUT : ancienReglage(l.valeur);
  if (!ancien) {
    return { ok: false, message: 'Réglages Dropbox illisibles : reconnectez Dropbox.' };
  }
  const jetonBase = l.etat === 'present' ? l.secret : null;
  const maintenant = new Date();
  let compte: { accountId: string; email: string } | null = null;
  let resultat: { ok: boolean; message: string };
  try {
    const { service } = await resoudreStockage();
    const espace = await espaceEffectif(db);
    const { ms } = await sonderStockage(service, espace, maintenant.toISOString().slice(0, 10));
    if (service instanceof DropboxStorageService) {
      compte = await service.compteCourant();
      if (ancien.accountId && compte.accountId !== ancien.accountId) {
        throw new Error(
          `Le jeton ouvre le compte Dropbox ${compte.email}, pas celui enregistré (${ancien.compteEmail || ancien.accountId}).`,
        );
      }
      // Premier enregistrement du compte alors que des fichiers existent : le jeton doit prouver qu'il les voit.
      const temoin = ancien.accountId ? null : await cleStockageExistante(db);
      if (temoin && !(await service.exists(temoin))) {
        throw new Error(
          `Le compte Dropbox ${compte.email} ne contient pas les documents déjà déposés : compte non enregistré.`,
        );
      }
    }
    resultat = { ok: true, message: `Écriture, relecture et suppression réussies (${ms} ms).` };
  } catch (e) {
    compte = null;
    const brut = e instanceof Error ? e.message : String(e);
    resultat = {
      ok: false,
      message: `Échec du test : ${expurger(brut, jetonBase)}`.slice(0, 1000),
    };
  }
  // Relu juste avant l'écriture : un réglage modifié pendant la sonde (sous-dossier, actif, connexion) n'est pas
  // écrasé ; seuls le résultat du test et, s'il était inconnu, le compte sont mis à jour.
  const frais = await lireReglage<unknown>(db, 'dropbox');
  const courant = frais.etat === 'absent' ? DEFAUT : ancienReglage(frais.valeur);
  if (!courant) return resultat;
  const champs = ['dernierTest'];
  const nouveau: ReglagesDropbox = {
    ...courant,
    dernierTest: { le: maintenant.toISOString(), ...resultat },
  };
  const memeJeton = (frais.etat === 'present' ? frais.secret : null) === jetonBase;
  if (compte && !courant.accountId && memeJeton) {
    nouveau.accountId = compte.accountId;
    nouveau.compteEmail = compte.email;
    champs.push('accountId', 'compteEmail');
  }
  await ecrireReglage(db, 'dropbox', nouveau, undefined, acteur.id);
  await journal(db, acteur, 'DROPBOX_TESTE', { ok: resultat.ok, champs });
  invaliderStockage();
  return resultat;
}
