import { cookies } from 'next/headers';
import { cache } from 'react';
import { getDb } from '../db';
import { getEnv, getSessionSecret } from '../env';
import { creerJeton, DUREE_SESSION_SECONDES, lireJeton } from './jeton';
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

export async function fermerSession(): Promise<void> {
  (await cookies()).delete(NOM_COOKIE);
}

/**
 * Utilisateur connecté (ou `null`), vérifié à chaque requête : signature, expiration, puis état en base.
 * Mémoïsé pour la durée d'un rendu.
 */
export const sessionCourante = cache(async () => {
  const jeton = (await cookies()).get(NOM_COOKIE)?.value;
  if (!jeton) return null;
  const contenu = await lireJeton(jeton, getSessionSecret());
  if (!contenu) return null;
  return chargerActeur(getDb(), contenu.sub, contenu.v);
});
