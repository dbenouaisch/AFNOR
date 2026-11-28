'use server';

import { revalidatePath } from 'next/cache';
import { exigerSession } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import { definirEtape, ErreurParcours } from '@/lib/parcours/service';

export interface EtatEtape {
  erreur?: string;
  ok?: boolean;
}

export async function enregistrerEtape(
  centreId: string,
  _etat: EtatEtape,
  f: FormData,
): Promise<EtatEtape> {
  const acteur = await exigerSession();
  const champ = (n: string) => {
    const v = f.get(n);
    return typeof v === 'string' ? v : '';
  };
  try {
    await definirEtape(getDb(), acteur, centreId, {
      etape: champ('etape'),
      statut: champ('statut'),
      date: champ('date'),
    });
  } catch (e) {
    if (e instanceof ErreurParcours) return { erreur: e.message };
    throw e;
  }
  revalidatePath(`/centres/${centreId}`);
  return { ok: true };
}
