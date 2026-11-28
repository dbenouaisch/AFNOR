'use server';

import { revalidatePath } from 'next/cache';
import { exigerSession } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import { marquerLue, toutMarquerLu } from '@/lib/notifications/service';

export async function lire(f: FormData): Promise<void> {
  const acteur = await exigerSession();
  const id = f.get('id');
  if (typeof id === 'string') await marquerLue(getDb(), acteur.id, id);
  revalidatePath('/notifications');
}

export async function toutLire(): Promise<void> {
  const acteur = await exigerSession();
  await toutMarquerLu(getDb(), acteur.id);
  revalidatePath('/notifications');
}
