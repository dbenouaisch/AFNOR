import { cookies } from 'next/headers';
import { cache } from 'react';
import { getDb } from '../db';
import { getEnv, getSessionSecret } from '../env';
import { creerJeton, DUREE_SESSION_SECONDES, lireJeton } from './jeton';
import { creerJetonAttenteMfa, DUREE_ATTENTE_MFA_SECONDES, lireJetonAttenteMfa } from './jeton-mfa';
import { mfaManquante } from './mfa-regle';
import { chargerActeur } from './service';

const NOM_COOKIE = 'session';

/** Pose le cookie de session : httpOnly, SameSite=Lax, Secure en production. */
export async function ouvrirSession(utilisateurId: string, versionJeton: number): Promise<void> {
  const jeton = await creerJeton({ sub: utilisateurId, v: versionJeton }, getSessionSecret());
  (await cookies()).set(NOM_COOKIE, jeton, {
    httpOnly: true,
    secure: getEnv().NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: DUREE_SESSION_SECONDES,
  });
}

const COOKIE_ATTENTE = 'mfa_attente';

/** Cookie d'attente du second facteur : ne donne accès à rien d'autre qu'à la page de saisie du code. */
export async function poserAttenteMfa(utilisateurId: string): Promise<void> {
  const jeton = await creerJetonAttenteMfa(utilisateurId, getSessionSecret());
  (await cookies()).set(COOKIE_ATTENTE, jeton, {
    httpOnly: true,
    secure: getEnv().NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/connexion',
    maxAge: DUREE_ATTENTE_MFA_SECONDES,
  });
}

export async function lireAttenteMfa(): Promise<string | null> {
  const jeton = (await cookies()).get(COOKIE_ATTENTE)?.value;
  return jeton ? lireJetonAttenteMfa(jeton, getSessionSecret()) : null;
}

export async function effacerAttenteMfa(): Promise<void> {
  (await cookies()).delete({ name: COOKIE_ATTENTE, path: '/connexion' });
}

export async function fermerSession(): Promise<void> {
  (await cookies()).delete(NOM_COOKIE);
}

/**
 * Utilisateur connecté (ou `null`), vérifié à chaque requête : signature, expiration, puis état en base.
 * Mémoïsé pour la durée d'un rendu. Utilisé seulement par /securite : tout le reste passe par `sessionCourante`.
 */
export const sessionBrute = cache(async () => {
  const jeton = (await cookies()).get(NOM_COOKIE)?.value;
  if (!jeton) return null;
  const contenu = await lireJeton(jeton, getSessionSecret());
  if (!contenu) return null;
  return chargerActeur(getDb(), contenu.sub, contenu.v);
});

/**
 * Session pour l'application : refusée tant qu'un rôle qui impose le double facteur ne l'a pas activé, ou tant qu'un
 * changement de mot de passe exigé n'est pas fait (pages, actions serveur et routes d'API passent toutes par ici).
 */
export const sessionCourante = cache(async () => {
  const a = await sessionBrute();
  return a && !mfaManquante(a) && !a.changerMotDePasseRequis ? a : null;
});
