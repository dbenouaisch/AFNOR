'use server';

import { redirect } from 'next/navigation';
import { ErreurMotDePasse, reinitialiserMotDePasse } from '@/lib/auth/mot-de-passe-service';
import { getCourrier, urlApplication } from '@/lib/courrier';
import { getDb } from '@/lib/db';

export interface EtatReinitialisation {
  erreur?: string;
}

export async function choisir(
  jeton: string,
  _e: EtatReinitialisation,
  f: FormData,
): Promise<EtatReinitialisation> {
  const nouveau = f.get('nouveau');
  const confirmation = f.get('confirmation');
  if (typeof nouveau !== 'string' || typeof confirmation !== 'string') {
    return { erreur: 'Saisissez le nouveau mot de passe.' };
  }
  if (nouveau !== confirmation) {
    return { erreur: 'La confirmation ne correspond pas au nouveau mot de passe.' };
  }
  try {
    await reinitialiserMotDePasse(
      { db: getDb(), courrier: getCourrier(), urlApp: urlApplication() },
      { jeton, motDePasse: nouveau },
    );
  } catch (e) {
    if (e instanceof ErreurMotDePasse) return { erreur: e.message };
    throw e;
  }
  redirect('/connexion?mot-de-passe=change');
}
