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
import { sessionBrute } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { getSessionSecret } from '@/lib/env';

export interface EtatSecurite {
  erreur?: string;
  secret?: string;
  uri?: string;
  codesSecours?: string[];
}

async function acteur() {
  const a = await sessionBrute();
  if (!a) redirect('/connexion');
  return a;
}

export async function commencer(): Promise<EtatSecurite> {
  const a = await acteur();
  try {
    return await demarrerActivation(getDb(), getSessionSecret(), a.id);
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
