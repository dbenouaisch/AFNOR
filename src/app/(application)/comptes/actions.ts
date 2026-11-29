'use server';

import { revalidatePath } from 'next/cache';
import { exigerDroit } from '@/lib/acces/garde';
import {
  envoyerLienReinitialisation,
  ErreurMotDePasse,
  exigerChangementMotDePasse,
} from '@/lib/auth/mot-de-passe-service';
import { normaliserEmail } from '@/lib/auth/email';
import { getCourrier, urlApplication } from '@/lib/courrier';
import { getDb } from '@/lib/db';

export interface EtatCompte {
  erreur?: string;
  ok?: string;
}

const deps = () => ({ db: getDb(), courrier: getCourrier(), urlApp: urlApplication() });

async function agir(mode: 'lien' | 'exiger', cibleId: string): Promise<EtatCompte> {
  const acteur = await exigerDroit('COMPTE_REINITIALISER');
  try {
    if (mode === 'lien') {
      await envoyerLienReinitialisation(deps(), acteur, cibleId);
      revalidatePath('/equipe');
      return { ok: 'Lien envoyé par e-mail.' };
    }
    await exigerChangementMotDePasse(deps(), acteur, cibleId);
    revalidatePath('/equipe');
    return {
      ok: 'Sessions fermées : un nouveau mot de passe sera exigé à la prochaine connexion.',
    };
  } catch (e) {
    if (e instanceof ErreurMotDePasse) return { erreur: e.message };
    throw e;
  }
}

export async function envoyerLien(cibleId: string): Promise<EtatCompte> {
  return agir('lien', cibleId);
}

export async function exigerChangement(cibleId: string): Promise<EtatCompte> {
  return agir('exiger', cibleId);
}

/** Même chose à partir de l'adresse e-mail du compte (siège et administrateur). */
export async function agirParEmail(_e: EtatCompte, f: FormData): Promise<EtatCompte> {
  const email = f.get('email');
  const mode = f.get('mode') === 'exiger' ? 'exiger' : 'lien';
  if (typeof email !== 'string' || !email.trim())
    return { erreur: 'Saisissez l’adresse e-mail du compte.' };
  await exigerDroit('COMPTE_REINITIALISER');
  const u = await getDb().utilisateur.findUnique({ where: { email: normaliserEmail(email) } });
  if (!u) return { erreur: 'Compte introuvable.' };
  return agir(mode, u.id);
}
