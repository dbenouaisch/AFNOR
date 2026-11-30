'use server';

import { revalidatePath } from 'next/cache';
import { exigerSession } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import { ErreurVerification } from '@/lib/verifications/regles';
import {
  annulerVerification,
  enregistrerVerification,
  SaisieVerificationInvalide,
} from '@/lib/verifications/service';

export interface EtatVerification {
  erreur?: string;
}

const MESSAGE_SAISIE = 'La saisie est invalide. Vérifiez les champs et réessayez.';

const champ = (f: FormData, nom: string) => {
  const v = f.get(nom);
  return typeof v === 'string' ? v : '';
};

async function executer(f: FormData, agir: () => Promise<void>): Promise<EtatVerification> {
  try {
    await agir();
  } catch (e) {
    if (e instanceof ErreurVerification) return { erreur: e.message };
    if (e instanceof SaisieVerificationInvalide) return { erreur: MESSAGE_SAISIE };
    throw e;
  }
  revalidatePath('/controles');
  revalidatePath(`/controles/${champ(f, 'centreId')}/${champ(f, 'engagementId')}`);
  return {};
}

export async function enregistrer(_e: EtatVerification, f: FormData): Promise<EtatVerification> {
  const acteur = await exigerSession();
  return executer(f, async () => {
    await enregistrerVerification(getDb(), acteur, {
      centreId: champ(f, 'centreId'),
      engagementId: champ(f, 'engagementId'),
      verifieLe: champ(f, 'verifieLe'),
      documentVersionId: champ(f, 'documentVersionId') || undefined,
      confirmeSansPreuve: champ(f, 'confirmeSansPreuve') === '1',
      commentaire: champ(f, 'commentaire') || undefined,
    });
  });
}

export async function annuler(_e: EtatVerification, f: FormData): Promise<EtatVerification> {
  const acteur = await exigerSession();
  return executer(f, () =>
    annulerVerification(getDb(), acteur, champ(f, 'verificationId'), champ(f, 'motif')),
  );
}
