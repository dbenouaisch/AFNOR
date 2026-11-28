'use server';

import { revalidatePath } from 'next/cache';
import { exigerSession } from '@/lib/acces/garde';
import {
  annulerAction,
  cloturerAction,
  creerAction,
  ErreurAction,
  rouvrirAction,
} from '@/lib/actions/service';
import { getDb } from '@/lib/db';
import { ErreurSeance, saisirSeance } from '@/lib/seances/service';

export interface EtatAction {
  erreur?: string;
  ok?: boolean;
}

const champ = (f: FormData, n: string) => {
  const v = f.get(n);
  return typeof v === 'string' ? v : '';
};

export async function creer(_etat: EtatAction, f: FormData): Promise<EtatAction> {
  const acteur = await exigerSession();
  const db = getDb();
  try {
    const centreId = champ(f, 'centreId');
    const codes = champ(f, 'codes')
      .split(/[\s,;]+/)
      .map((c) => c.trim())
      .filter(Boolean);
    const dossiers = codes.length
      ? await db.dossier.findMany({
          where: { centreId, code: { in: codes } },
          select: { id: true, code: true },
        })
      : [];
    if (dossiers.length !== new Set(codes).size) {
      return { erreur: 'Un code dossier est inconnu pour ce centre.' };
    }
    await creerAction(db, acteur, {
      centreId,
      titre: champ(f, 'titre'),
      pourquoi: champ(f, 'pourquoi'),
      type: champ(f, 'type'),
      echeance: champ(f, 'echeance'),
      responsableId: champ(f, 'responsableId'),
      dossierIds: dossiers.map((d) => d.id),
    });
  } catch (e) {
    if (e instanceof ErreurAction) return { erreur: e.message };
    throw e;
  }
  revalidatePath('/actions');
  return { ok: true };
}

async function simple(id: string, fn: () => Promise<void>): Promise<EtatAction> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof ErreurAction) return { erreur: e.message };
    throw e;
  }
  revalidatePath(`/actions/${id}`);
  revalidatePath('/actions');
  return { ok: true };
}

export async function valider(id: string): Promise<EtatAction> {
  const acteur = await exigerSession();
  return simple(id, () => cloturerAction(getDb(), acteur, id));
}

export async function annuler(id: string): Promise<EtatAction> {
  const acteur = await exigerSession();
  return simple(id, () => annulerAction(getDb(), acteur, id));
}

export async function rouvrir(id: string, _etat: EtatAction, f: FormData): Promise<EtatAction> {
  const acteur = await exigerSession();
  return simple(id, () => rouvrirAction(getDb(), acteur, id, champ(f, 'motif')));
}

export async function enregistrerSeance(
  actionId: string,
  dossierId: string,
  type: 'M3' | 'M6' | 'M12',
  _etat: EtatAction,
  f: FormData,
): Promise<EtatAction> {
  const acteur = await exigerSession();
  const terminer = champ(f, 'intention') === 'valider';
  try {
    await saisirSeance(getDb(), acteur, actionId, dossierId, {
      realisee: champ(f, 'realisee') === 'oui',
      dateRealisee: champ(f, 'dateRealisee'),
      evolution: champ(f, 'evolution') as '',
      satisfaction: champ(f, 'satisfaction') as '',
      note: champ(f, 'note'),
      confirmeSansNomPatient: champ(f, 'confirme') === 'on',
      type,
      terminer,
    });
  } catch (e) {
    if (e instanceof ErreurSeance || e instanceof ErreurAction) return { erreur: e.message };
    throw e;
  }
  revalidatePath(`/actions/${actionId}`);
  return { ok: true };
}
