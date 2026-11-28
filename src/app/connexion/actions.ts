'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { ouvrirSession, fermerSession } from '@/lib/auth/session';
import { limiteurConnexion } from '@/lib/auth/limiteur-global';
import { destinationApresConnexion, ROUTES } from '@/lib/auth/redirection';
import { authentifier, chargerActeur } from '@/lib/auth/service';
import { getDb } from '@/lib/db';

export interface EtatConnexion {
  erreur?: string;
}

const MESSAGES = {
  IDENTIFIANTS_INVALIDES: 'Adresse e-mail ou mot de passe incorrect.',
  TROP_DE_TENTATIVES: 'Trop de tentatives. Réessayez dans quelques minutes.',
} as const;

/** Adresse IP du client, telle que transmise par Caddy (première valeur de X-Forwarded-For). */
async function adresseIp(): Promise<string | undefined> {
  const h = await headers();
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || undefined;
}

export async function connecter(
  _etat: EtatConnexion,
  formulaire: FormData,
): Promise<EtatConnexion> {
  const email = formulaire.get('email');
  const motDePasse = formulaire.get('motDePasse');
  if (typeof email !== 'string' || typeof motDePasse !== 'string' || !email || !motDePasse) {
    return { erreur: 'Saisissez votre adresse e-mail et votre mot de passe.' };
  }

  const db = getDb();
  const resultat = await authentifier(db, limiteurConnexion(), {
    email,
    motDePasse,
    adresseIp: await adresseIp(),
  });
  if (!resultat.ok) return { erreur: MESSAGES[resultat.raison] };

  const acteur = await chargerActeur(db, resultat.utilisateurId, resultat.versionJeton);
  if (!acteur) return { erreur: MESSAGES.IDENTIFIANTS_INVALIDES };

  await ouvrirSession(resultat.utilisateurId, resultat.versionJeton);
  redirect(destinationApresConnexion(acteur));
}

export async function deconnecter(): Promise<void> {
  await fermerSession();
  redirect(ROUTES.connexion);
}
