import { NextResponse } from 'next/server';
import { sessionCourante } from '@/lib/auth/session';
import { urlApplication } from '@/lib/courrier';
import { peut } from '@/lib/droits';
import { getEnv, getSessionSecret } from '@/lib/env';
import {
  CHEMIN_COOKIE_ETAT,
  COOKIE_ETAT,
  creerEtat,
  DUREE_ETAT_SECONDES,
  URL_RETOUR,
  urlAutorisation,
  urlResultat,
} from '@/lib/reglages/oauth-dropbox';
import { applicationDropbox } from '@/lib/stockage';

export const dynamic = 'force-dynamic';

/** « Connecter Dropbox » : pose le `state` signé (10 minutes) puis redirige vers l'autorisation Dropbox. */
export async function GET() {
  const acteur = await sessionCourante();
  // Refus sans fuite : même réponse que pour une page inexistante.
  if (!acteur || !peut(acteur, 'ADMINISTRATION_ECRIRE')) {
    return new Response('Introuvable', { status: 404 });
  }
  const base = urlApplication();
  const app = applicationDropbox();
  if (!app) {
    return NextResponse.redirect(new URL(urlResultat('configuration'), base), 303);
  }
  const { state, cookie } = await creerEtat(getSessionSecret());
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
