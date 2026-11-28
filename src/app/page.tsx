import { redirect } from 'next/navigation';
import { destinationApresConnexion, ROUTES } from '@/lib/auth/redirection';
import { sessionBrute } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export default async function Accueil() {
  const acteur = await sessionBrute();
  redirect(acteur ? destinationApresConnexion(acteur) : ROUTES.connexion);
}
