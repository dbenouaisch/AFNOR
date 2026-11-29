'use server';

import { headers } from 'next/headers';
import { limiteurConnexion } from '@/lib/auth/limiteur-global';
import { demanderReinitialisation } from '@/lib/auth/mot-de-passe-service';
import { getCourrier, urlApplication } from '@/lib/courrier';
import { getDb } from '@/lib/db';

export interface EtatOubli {
  envoye?: boolean;
  erreur?: string;
}

/** Même réponse que l'adresse existe ou non : rien n'est révélé sur les comptes. */
export async function demander(_e: EtatOubli, f: FormData): Promise<EtatOubli> {
  const email = f.get('email');
  if (typeof email !== 'string' || !email.trim())
    return { erreur: 'Saisissez votre adresse e-mail.' };
  const h = await headers();
  const adresseIp = h.get('x-forwarded-for')?.split(',')[0]?.trim() || undefined;
  await demanderReinitialisation(
    { db: getDb(), courrier: getCourrier(), urlApp: urlApplication() },
    limiteurConnexion(),
    { email, adresseIp },
  );
  return { envoye: true };
}
