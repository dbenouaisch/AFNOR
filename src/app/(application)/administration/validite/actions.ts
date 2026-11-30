'use server';

import { revalidatePath } from 'next/cache';
import { exigerSession } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import { ErreurVerification } from '@/lib/verifications/regles';
import { reglerDureeValidite, SaisieVerificationInvalide } from '@/lib/verifications/service';

export interface EtatDuree {
  erreur?: string;
  ok?: boolean;
}

const texte = (f: FormData, nom: string) => {
  const v = f.get(nom);
  return typeof v === 'string' ? v.trim() : '';
};

/** Fixe la durée de validité (en mois) d'un engagement ; les droits et les bornes sont appliqués par le service. */
export async function regler(_e: EtatDuree, f: FormData): Promise<EtatDuree> {
  const acteur = await exigerSession();
  const brut = texte(f, 'mois');
  // Nombre() accepterait '' (0) et '1e1' : seuls les entiers décimaux sont une saisie valide.
  const mois = /^\d+$/.test(brut) ? Number(brut) : Number.NaN;
  try {
    await reglerDureeValidite(getDb(), acteur, texte(f, 'engagementId'), mois);
  } catch (e) {
    if (e instanceof ErreurVerification) return { erreur: e.message };
    if (e instanceof SaisieVerificationInvalide) {
      return { erreur: 'La saisie est invalide. Vérifiez les champs et réessayez.' };
    }
    throw e;
  }
  revalidatePath('/administration/validite');
  return { ok: true };
}
