'use server';

import { redirect } from 'next/navigation';
import { ROUTES } from '@/lib/auth/redirection';
import { chargerActeur } from '@/lib/auth/service';
import { ouvrirSession } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { accepterInvitationSiege, apercuInvitationSiege } from '@/lib/equipe/comptes-siege';
import { ErreurEquipe, accepterInvitation } from '@/lib/equipe/invitations';

export interface EtatAcceptation {
  erreur?: string;
}

function texte(f: FormData, nom: string): string | undefined {
  const v = f.get(nom);
  return typeof v === 'string' && v ? v : undefined;
}

export async function accepter(
  jeton: string,
  _etat: EtatAcceptation,
  formulaire: FormData,
): Promise<EtatAcceptation> {
  const motDePasse = texte(formulaire, 'motDePasse');
  if (motDePasse !== undefined && motDePasse !== texte(formulaire, 'confirmation')) {
    return { erreur: 'Les deux mots de passe ne sont pas identiques.' };
  }
  const db = getDb();
  let resultat;
  try {
    // Un lien de siège et un lien de centre suivent la même route : l'aperçu dit duquel il s'agit.
    const accepter = (await apercuInvitationSiege(db, jeton))
      ? accepterInvitationSiege
      : accepterInvitation;
    resultat = await accepter(db, {
      jeton,
      nom: texte(formulaire, 'nom'),
      prenom: texte(formulaire, 'prenom'),
      motDePasse,
    });
  } catch (e) {
    if (e instanceof ErreurEquipe) return { erreur: e.message };
    throw e;
  }
  // Compte existant : on ne pose pas de session sans mot de passe, la personne se connecte comme d'habitude.
  if (!resultat.compteCree) redirect(`${ROUTES.connexion}?invitation=acceptee`);
  const acteur = await chargerActeur(db, resultat.utilisateurId, 0);
  if (!acteur) redirect(ROUTES.connexion);
  await ouvrirSession(resultat.utilisateurId, 0);
  redirect('/bienvenue');
}
