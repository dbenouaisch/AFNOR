import { type NextRequest, NextResponse } from 'next/server';
import { sessionCourante } from '@/lib/auth/session';
import { urlApplication } from '@/lib/courrier';
import { getDb } from '@/lib/db';
import { peut } from '@/lib/droits';
import { getSessionSecret } from '@/lib/env';
import { enregistrerConnexionDropbox } from '@/lib/reglages/dropbox';
import {
  CHEMIN_COOKIE_ETAT,
  COOKIE_ETAT,
  traiterRetour,
  URL_RETOUR,
  urlResultat,
} from '@/lib/reglages/oauth-dropbox';
import { applicationDropbox } from '@/lib/stockage';

export const dynamic = 'force-dynamic';

/** Retour de Dropbox : vérifie le droit et le `state`, enregistre la connexion, efface le cookie. */
export async function GET(requete: NextRequest) {
  const acteur = await sessionCourante();
  if (!acteur || !peut(acteur, 'ADMINISTRATION_ECRIRE')) {
    return new Response('Introuvable', { status: 404 });
  }
  const base = urlApplication();
  const app = applicationDropbox();
  const cookie = requete.cookies.get(COOKIE_ETAT)?.value;
  const cible = app
    ? await traiterRetour(requete.nextUrl.searchParams, {
        cookie,
        utilisateurId: acteur.id,
        secret: getSessionSecret(),
        config: app,
        redirectUri: `${base}${URL_RETOUR}`,
        enregistrer: (donnees) => enregistrerConnexionDropbox(getDb(), acteur, donnees),
      })
    : urlResultat('configuration');
  const reponse = NextResponse.redirect(`${base}${cible}`, 303);
  reponse.cookies.delete({ name: COOKIE_ETAT, path: CHEMIN_COOKIE_ETAT });
  return reponse;
}
