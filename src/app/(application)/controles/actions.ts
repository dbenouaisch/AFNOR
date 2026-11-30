'use server';

import { revalidatePath } from 'next/cache';
import { exigerSession } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import { ErreurVerification } from '@/lib/verifications/regles';
import { definirApplicabilite, SaisieVerificationInvalide } from '@/lib/verifications/service';

export interface EtatApplicabilite {
  erreur?: string;
}

const texte = (f: FormData, nom: string) => {
  const v = f.get(nom);
  return typeof v === 'string' ? v : '';
};

/** Marque un couple centre × engagement applicable ou non (motif obligatoire dans ce dernier cas). */
export async function basculerApplicabilite(
  _e: EtatApplicabilite,
  f: FormData,
): Promise<EtatApplicabilite> {
  const acteur = await exigerSession();
  try {
    await definirApplicabilite(getDb(), acteur, {
      centreId: texte(f, 'centreId'),
      engagementId: texte(f, 'engagementId'),
      applicable: texte(f, 'applicable') === '1',
      motif: texte(f, 'motif') || undefined,
    });
  } catch (e) {
    if (e instanceof ErreurVerification) return { erreur: e.message };
    if (e instanceof SaisieVerificationInvalide) {
      return { erreur: 'La saisie est invalide. Vérifiez les champs et réessayez.' };
    }
    throw e;
  }
  revalidatePath('/controles');
  return {};
}
