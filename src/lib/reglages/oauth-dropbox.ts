import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import { origineValide } from '../documents/http';
import { type Acteur, peut } from '../droits';
import { DropboxStorageService, ErreurDropbox } from '../stockage/dropbox';
import { CompteDropboxVerrouille } from './dropbox';

// Connexion Dropbox par OAuth (écran d'administration) : « connecter » pose un `state` aléatoire dans un cookie
// signé et redirige vers Dropbox ; « retour » vérifie ce `state`, échange le code contre un jeton de
// renouvellement, lit le compte et l'enregistre (chiffré) par `enregistrerConnexionDropbox`.
// Ni le code ni le jeton n'apparaissent dans une adresse de redirection, un message d'erreur ou un journal.

export const URL_RETOUR = '/administration/dropbox/retour';
export const COOKIE_ETAT = 'dropbox_oauth';
/** Le cookie n'est envoyé qu'aux routes de connexion Dropbox. */
export const CHEMIN_COOKIE_ETAT = '/administration/dropbox';
export const DUREE_ETAT_SECONDES = 10 * 60;

const AUTORISATION = 'https://www.dropbox.com/oauth2/authorize';
const API = 'https://api.dropboxapi.com';
const PORTEES = 'files.metadata.read files.metadata.write files.content.read files.content.write';

export type ApplicationDropbox = { appKey: string; appSecret: string };

export function urlAutorisation(appKey: string, state: string, redirectUri: string): string {
  const u = new URL(AUTORISATION);
  u.search = new URLSearchParams({
    client_id: appKey,
    response_type: 'code',
    token_access_type: 'offline',
    scope: PORTEES,
    redirect_uri: redirectUri,
    state,
  }).toString();
  return u.toString();
}

// Clé dérivée de SESSION_SECRET, distincte de celle des sessions et de l'attente MFA.
const cle = (secret: string) => new TextEncoder().encode(`${secret}|oauth-dropbox`);

/** Nouveau `state` aléatoire et le cookie signé qui le porte, lié à l'administrateur (valable 10 minutes). */
export async function creerEtat(
  secret: string,
  utilisateurId: string,
  maintenant: Date = new Date(),
): Promise<{ state: string; cookie: string }> {
  const state = randomBytes(32).toString('base64url');
  const cookie = await new SignJWT({ p: 'oauth-dropbox', s: state })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(utilisateurId)
    .setIssuedAt(maintenant)
    .setExpirationTime(Math.floor(maintenant.getTime() / 1000) + DUREE_ETAT_SECONDES)
    .sign(cle(secret));
  return { state, cookie };
}

function egalTempsConstant(a: string, b: string): boolean {
  // Empreintes de même longueur : la comparaison ne dépend ni du contenu ni de la longueur.
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

/**
 * Vrai si le cookie est signé, non expiré, émis pour cet utilisateur et porte exactement le `state` reçu.
 * Ne lève jamais.
 */
export async function verifierEtat(
  cookie: string | undefined,
  state: string | null,
  secret: string,
  utilisateurId: string,
  maintenant: Date = new Date(),
): Promise<boolean> {
  if (!cookie || !state) return false;
  try {
    const { payload } = await jwtVerify(cookie, cle(secret), {
      algorithms: ['HS256'],
      currentDate: maintenant,
    });
    if (payload['p'] !== 'oauth-dropbox' || typeof payload['s'] !== 'string') return false;
    if (payload.sub !== utilisateurId) return false;
    return egalTempsConstant(payload['s'], state);
  } catch {
    return false;
  }
}

/** Échange le code d'autorisation contre le jeton de renouvellement (`token_access_type=offline`). */
export async function echangerCode(
  code: string,
  redirectUri: string,
  config: ApplicationDropbox,
  http: typeof fetch = fetch,
): Promise<{ jeton: string; accountId: string }> {
  const r = await http(`${API}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: config.appKey,
      client_secret: config.appSecret,
    }),
  });
  if (!r.ok) throw new ErreurDropbox(r.status, `Échange du code Dropbox refusé (${r.status}).`);
  const j = (await r.json().catch(() => ({}))) as { refresh_token?: unknown; account_id?: unknown };
  if (typeof j.refresh_token !== 'string' || !j.refresh_token || typeof j.account_id !== 'string') {
    throw new Error('Réponse de Dropbox incomplète : aucun jeton de renouvellement.');
  }
  return { jeton: j.refresh_token, accountId: j.account_id };
}

/** Compte Dropbox du jeton de renouvellement (`users/get_current_account`) : prouve aussi que le jeton marche. */
export async function compteCourant(
  jeton: string,
  config: ApplicationDropbox,
  http: typeof fetch = fetch,
): Promise<{ accountId: string; email: string }> {
  return new DropboxStorageService({ ...config, refreshToken: jeton, fetch: http }).compteCourant();
}

export type MotifErreur =
  'state' | 'refus' | 'echange' | 'compte_verrouille' | 'enregistrement' | 'configuration';

export const urlResultat = (motif?: MotifErreur) =>
  motif ? `/administration?dropbox=erreur&motif=${motif}` : '/administration?dropbox=ok';

export interface DepsRetour {
  cookie: string | undefined;
  /** Administrateur connecté : le `state` doit avoir été émis pour lui. */
  utilisateurId: string;
  secret: string;
  config: ApplicationDropbox;
  redirectUri: string;
  /** `enregistrerConnexionDropbox` liée à la base et à l'acteur (droit vérifié, chiffrement, verrouillage). */
  enregistrer: (donnees: {
    jeton: string;
    accountId: string;
    compteEmail: string;
  }) => Promise<void>;
  http?: typeof fetch;
  maintenant?: Date;
}

/** Traite le retour de Dropbox ; renvoie le chemin de redirection (jamais le code ni le jeton). */
export async function traiterRetour(params: URLSearchParams, d: DepsRetour): Promise<string> {
  if (
    !(await verifierEtat(d.cookie, params.get('state'), d.secret, d.utilisateurId, d.maintenant))
  ) {
    return urlResultat('state');
  }
  if (params.get('error')) return urlResultat('refus');
  const code = params.get('code');
  if (!code) return urlResultat('echange');
  let donnees;
  try {
    const { jeton, accountId } = await echangerCode(code, d.redirectUri, d.config, d.http);
    const compte = await compteCourant(jeton, d.config, d.http);
    if (compte.accountId !== accountId) return urlResultat('echange');
    donnees = { jeton, accountId, compteEmail: compte.email };
  } catch {
    return urlResultat('echange');
  }
  try {
    await d.enregistrer(donnees);
  } catch (e) {
    return urlResultat(
      e instanceof CompteDropboxVerrouille ? 'compte_verrouille' : 'enregistrement',
    );
  }
  return urlResultat();
}

/** « Connecter Dropbox » (POST) : notre propre origine et le droit ADMINISTRATION_ECRIRE. */
export function connexionAutorisee(requete: Request, acteur: Acteur | null): boolean {
  return origineValide(requete) && !!acteur && peut(acteur, 'ADMINISTRATION_ECRIRE');
}
