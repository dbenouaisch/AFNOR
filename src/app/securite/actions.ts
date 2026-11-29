'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { limiteurConnexion } from '@/lib/auth/limiteur-global';
import {
  confirmerActivation,
  demarrerActivation,
  desactiverMfa,
  ErreurMfa,
  verifierSecondFacteur,
} from '@/lib/auth/mfa';
import { mfaObligatoire } from '@/lib/auth/mfa-regle';
import { ouvrirSession, sessionBrute } from '@/lib/auth/session';
import QRCode from 'qrcode';
import { getDb } from '@/lib/db';
import { getCourrier, urlApplication } from '@/lib/courrier';
import { changerMotDePasse, ErreurMotDePasse } from '@/lib/auth/mot-de-passe-service';
import { getSessionSecret } from '@/lib/env';

export interface EtatSecurite {
  erreur?: string;
  secret?: string;
  uri?: string;
  /** QR code (SVG) de l'URI d'activation, à scanner avec l'application d'authentification. */
  qrSvg?: string;
  codesSecours?: string[];
  ok?: string;
}

async function acteur() {
  const a = await sessionBrute();
  if (!a) redirect('/connexion');
  return a;
}

export async function commencer(): Promise<EtatSecurite> {
  const a = await acteur();
  try {
    const r = await demarrerActivation(getDb(), getSessionSecret(), a.id);
    const qrSvg = r.uri ? await QRCode.toString(r.uri, { type: 'svg', margin: 1 }) : undefined;
    return { ...r, qrSvg };
  } catch (e) {
    if (e instanceof ErreurMfa) return { erreur: e.message };
    throw e;
  }
}

/** Confirme l'activation. L'activation révoque les sessions : on rouvre donc la connexion après l'affichage des codes de secours. */
export async function confirmer(_e: EtatSecurite, f: FormData): Promise<EtatSecurite> {
  const a = await acteur();
  const code = f.get('code');
  if (typeof code !== 'string') return { erreur: 'Saisissez le code.' };
  try {
    const codesSecours = await confirmerActivation(
      getDb(),
      limiteurConnexion(),
      getSessionSecret(),
      a.id,
      code,
    );
    return { codesSecours };
  } catch (e) {
    if (e instanceof ErreurMfa) return { erreur: e.message };
    throw e;
  }
}

export async function desactiver(_e: EtatSecurite, f: FormData): Promise<EtatSecurite> {
  const a = await acteur();
  if (mfaObligatoire(a.roleGlobal)) {
    return { erreur: 'Le double facteur est obligatoire pour votre rôle.' };
  }
  const code = f.get('code');
  if (typeof code !== 'string') return { erreur: 'Saisissez un code pour confirmer.' };
  const r = await verifierSecondFacteur(
    getDb(),
    limiteurConnexion(),
    getSessionSecret(),
    a.id,
    code,
  );
  if (r !== 'OK') return { erreur: 'Code incorrect.' };
  await desactiverMfa(getDb(), a.id, a.id);
  revalidatePath('/securite');
  redirect('/connexion');
}

/** Changer son mot de passe (connecté). Les autres appareils sont déconnectés ; celui-ci reste ouvert. */
export async function changerMonMotDePasse(_e: EtatSecurite, f: FormData): Promise<EtatSecurite> {
  const a = await acteur();
  const champ = (n: string) => {
    const v = f.get(n);
    return typeof v === 'string' ? v : '';
  };
  if (champ('nouveau') !== champ('confirmation')) {
    return { erreur: 'La confirmation ne correspond pas au nouveau mot de passe.' };
  }
  try {
    const { versionJeton } = await changerMotDePasse(
      { db: getDb(), courrier: getCourrier(), urlApp: urlApplication() },
      limiteurConnexion(),
      a.id,
      { actuel: champ('actuel'), nouveau: champ('nouveau') },
    );
    await ouvrirSession(a.id, versionJeton);
  } catch (e) {
    if (e instanceof ErreurMotDePasse) return { erreur: e.message };
    throw e;
  }
  revalidatePath('/securite');
  return { ok: 'Mot de passe changé. Vos autres appareils ont été déconnectés.' };
}
