import { NextResponse } from 'next/server';
import { sessionCourante } from '@/lib/auth/session';
import { urlApplication } from '@/lib/courrier';
import { getEnv, getSessionSecret } from '@/lib/env';
import {
  CHEMIN_COOKIE_ETAT,
  connexionAutorisee,
  COOKIE_ETAT,
  creerEtat,
  DUREE_ETAT_SECONDES,
  URL_RETOUR,
  urlAutorisation,
  urlResultat,
} from '@/lib/reglages/oauth-dropbox';
import { applicationDropbox } from '@/lib/stockage';

export const dynamic = 'force-dynamic';

/**
 * « Connecter Dropbox » (formulaire POST, pas de GET) : pose le `state` signé et lié à l'administrateur
 * (10 minutes) puis redirige vers l'autorisation Dropbox.
 */
export async function POST(requete: Request) {
  const acteur = await sessionCourante();
  // Refus sans fuite (autre origine, non connecté, droit manquant) : même réponse qu'une page inexistante.
  if (!acteur || !connexionAutorisee(requete, acteur)) {
    return new Response('Introuvable', { status: 404 });
  }
  const base = urlApplication();
  const app = applicationDropbox();
  if (!app) {
    return NextResponse.redirect(`${base}${urlResultat('configuration')}`, 303);
  }
  const { state, cookie } = await creerEtat(getSessionSecret(), acteur.id);
  const reponse = NextResponse.redirect(
    urlAutorisation(app.appKey, state, `${base}${URL_RETOUR}`),
    303,
  );
  reponse.cookies.set(COOKIE_ETAT, cookie, {
    httpOnly: true,
    secure: getEnv().NODE_ENV === 'production',
    sameSite: 'lax',
    path: CHEMIN_COOKIE_ETAT,
    maxAge: DUREE_ETAT_SECONDES,
  });
  return reponse;
}
