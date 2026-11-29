import { notFound, redirect } from 'next/navigation';
import { getDb } from '../db';
import { type Acteur, type Action, type Cible, peut } from '../droits';
import { mfaManquante } from '../auth/mfa-regle';
import { sessionBrute, sessionCourante } from '../auth/session';
import { trouverCentre } from './centres';

export type ActeurConnecte = NonNullable<Awaited<ReturnType<typeof sessionCourante>>>;

/** Pour une page ou une action serveur : renvoie l'utilisateur connecté, sinon redirige vers la connexion. */
export async function exigerSession(): Promise<ActeurConnecte> {
  const brute = await sessionBrute();
  if (!brute) redirect('/connexion');
  if (mfaManquante(brute) || brute.changerMotDePasseRequis) redirect('/securite');
  const acteur = await sessionCourante();
  if (!acteur) redirect('/connexion');
  return acteur;
}

/** Page ou action serveur : exige un droit général (sans centre précis), sinon page « accès refusé ». */
export async function exigerDroit(action: Action, cible?: Cible): Promise<ActeurConnecte> {
  const acteur = await exigerSession();
  if (!peut(acteur, action, cible)) redirect('/acces-refuse');
  return acteur;
}

/** Page ou action serveur : exige un droit sur un centre précis ; 404 si le centre est interdit ou inconnu. */
export async function exigerCentre(
  action: Action,
  centreId: string,
  cible: Omit<Cible, 'centre'> = {},
) {
  const acteur = await exigerSession();
  const centre = await trouverCentre(getDb(), acteur, action, centreId, cible);
  if (!centre) notFound();
  return { acteur, centre };
}

/**
 * Route d'API : renvoie l'acteur ou une réponse 401 (non connecté) / 403 (droit manquant) à retourner telle quelle.
 */
export async function garderApi(
  action: Action,
  cible?: Cible,
): Promise<{ acteur: Acteur & ActeurConnecte } | { reponse: Response }> {
  const acteur = await sessionCourante();
  if (!acteur) return { reponse: Response.json({ erreur: 'Non connecté' }, { status: 401 }) };
  if (!peut(acteur, action, cible)) {
    return { reponse: Response.json({ erreur: 'Accès refusé' }, { status: 403 }) };
  }
  return { acteur };
}
