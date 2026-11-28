'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  effacerAttenteMfa,
  fermerSession,
  lireAttenteMfa,
  ouvrirSession,
  poserAttenteMfa,
} from '@/lib/auth/session';
import { verifierSecondFacteur } from '@/lib/auth/mfa';
import { getSessionSecret } from '@/lib/env';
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

  // Double facteur actif : aucune session tant que le code n'est pas saisi.
  if (acteur.mfaActif) {
    await poserAttenteMfa(acteur.id);
    redirect(ROUTES.verification);
  }
  await ouvrirSession(resultat.utilisateurId, resultat.versionJeton);
  redirect(destinationApresConnexion(acteur));
}

/** Deuxième étape : code de l'application d'authentification, ou code de secours. */
export async function verifierCode(
  _etat: EtatConnexion,
  formulaire: FormData,
): Promise<EtatConnexion> {
  const utilisateurId = await lireAttenteMfa();
  if (!utilisateurId) redirect(ROUTES.connexion);
  const code = formulaire.get('code');
  if (typeof code !== 'string' || !code.trim()) return { erreur: 'Saisissez votre code.' };
  const db = getDb();
  const r = await verifierSecondFacteur(
    db,
    limiteurConnexion(),
    getSessionSecret(),
    utilisateurId,
    code,
  );
  if (r === 'TROP_DE_TENTATIVES') return { erreur: MESSAGES.TROP_DE_TENTATIVES };
  if (r !== 'OK') return { erreur: 'Code incorrect ou déjà utilisé.' };
  const u = await db.utilisateur.findUniqueOrThrow({
    where: { id: utilisateurId },
    select: { versionJeton: true },
  });
  const acteur = await chargerActeur(db, utilisateurId, u.versionJeton);
  if (!acteur) redirect(ROUTES.connexion);
  await effacerAttenteMfa();
  await ouvrirSession(utilisateurId, u.versionJeton);
  redirect(destinationApresConnexion(acteur));
}

export async function deconnecter(): Promise<void> {
  await fermerSession();
  redirect(ROUTES.connexion);
}
