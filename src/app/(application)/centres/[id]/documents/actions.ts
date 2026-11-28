'use server';

import { revalidatePath } from 'next/cache';
import { exigerSession } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import {
  envoyerAuSiege,
  ErreurDocument,
  refuserDocument,
  validerDocument,
} from '@/lib/documents/service';

export interface EtatDocument {
  erreur?: string;
}

const champ = (f: FormData, nom: string) => {
  const v = f.get(nom);
  return typeof v === 'string' ? v : '';
};

async function executer(
  f: FormData,
  agir: (acteur: Awaited<ReturnType<typeof exigerSession>>, id: string) => Promise<void>,
): Promise<EtatDocument> {
  const acteur = await exigerSession();
  const centreId = champ(f, 'centreId');
  try {
    await agir(acteur, champ(f, 'documentId'));
  } catch (e) {
    if (e instanceof ErreurDocument) return { erreur: e.message };
    throw e;
  }
  revalidatePath(`/centres/${centreId}/documents`);
  return {};
}

export async function actionEnvoyer(_e: EtatDocument, f: FormData) {
  return executer(f, (a, id) => envoyerAuSiege(getDb(), a, id));
}
export async function actionValider(_e: EtatDocument, f: FormData) {
  return executer(f, (a, id) => validerDocument(getDb(), a, id));
}
export async function actionRefuser(_e: EtatDocument, f: FormData) {
  return executer(f, (a, id) => refuserDocument(getDb(), a, id, champ(f, 'motif')));
}
