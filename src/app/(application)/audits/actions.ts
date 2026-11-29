'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigerSession } from '@/lib/acces/garde';
import {
  ajouterNote,
  annulerAudit,
  changerControleurAudit,
  cloturerAudit,
  confirmerConstat,
  ErreurAudit,
  ouvrirAudit,
  rattacherRapport,
  planifierAudit,
} from '@/lib/audits/service';
import { getDb } from '@/lib/db';

export interface EtatAudit {
  erreur?: string;
  ok?: boolean;
}

const champ = (f: FormData, n: string) => {
  const v = f.get(n);
  return typeof v === 'string' ? v : '';
};

export async function planifier(_etat: EtatAudit, f: FormData): Promise<EtatAudit> {
  const acteur = await exigerSession();
  try {
    await planifierAudit(getDb(), acteur, {
      centreId: champ(f, 'centreId'),
      type: champ(f, 'type'),
      dateAudit: champ(f, 'dateAudit'),
      controleurId: champ(f, 'controleurId'),
    });
  } catch (e) {
    if (e instanceof ErreurAudit) return { erreur: e.message };
    throw e;
  }
  revalidatePath('/audits');
  return { ok: true };
}

export async function changerControleur(_etat: EtatAudit, f: FormData): Promise<EtatAudit> {
  const acteur = await exigerSession();
  try {
    await changerControleurAudit(getDb(), acteur, champ(f, 'auditId'), champ(f, 'controleurId'));
  } catch (e) {
    if (e instanceof ErreurAudit) return { erreur: e.message };
    throw e;
  }
  revalidatePath('/audits');
  return { ok: true };
}

export async function annuler(auditId: string): Promise<void> {
  const acteur = await exigerSession();
  try {
    await annulerAudit(getDb(), acteur, auditId);
  } catch (e) {
    if (!(e instanceof ErreurAudit)) throw e;
  }
  revalidatePath('/audits');
  redirect('/audits');
}

export async function ouvrir(auditId: string): Promise<void> {
  const acteur = await exigerSession();
  try {
    await ouvrirAudit(getDb(), acteur, auditId);
  } catch (e) {
    if (!(e instanceof ErreurAudit)) throw e;
  }
  revalidatePath(`/audits/${auditId}`);
}

export async function cloturer(auditId: string): Promise<void> {
  const acteur = await exigerSession();
  try {
    await cloturerAudit(getDb(), acteur, auditId);
  } catch (e) {
    if (!(e instanceof ErreurAudit)) throw e;
  }
  revalidatePath(`/audits/${auditId}`);
}

export async function enregistrerPoint(
  auditId: string,
  pointId: string,
  _etat: EtatAudit,
  f: FormData,
): Promise<EtatAudit> {
  const acteur = await exigerSession();
  try {
    await confirmerConstat(getDb(), acteur, auditId, pointId, {
      statut: champ(f, 'statut'),
      tacheLibelle: champ(f, 'tacheLibelle'),
      tacheEcheance: champ(f, 'tacheEcheance'),
    });
  } catch (e) {
    if (e instanceof ErreurAudit) return { erreur: e.message };
    throw e;
  }
  revalidatePath(`/audits/${auditId}`);
  return { ok: true };
}

export async function enregistrerNote(
  auditId: string,
  engagementId: string,
  _etat: EtatAudit,
  f: FormData,
): Promise<EtatAudit> {
  const acteur = await exigerSession();
  try {
    await ajouterNote(getDb(), acteur, auditId, {
      engagementId,
      texte: champ(f, 'texte'),
      visibilite: champ(f, 'visibilite'),
    });
  } catch (e) {
    if (e instanceof ErreurAudit) return { erreur: e.message };
    throw e;
  }
  revalidatePath(`/audits/${auditId}`);
  return { ok: true };
}

export async function rattacher(
  auditId: string,
  _etat: EtatAudit,
  f: FormData,
): Promise<EtatAudit> {
  const acteur = await exigerSession();
  try {
    await rattacherRapport(getDb(), acteur, auditId, champ(f, 'documentId'));
  } catch (e) {
    if (e instanceof ErreurAudit) return { erreur: e.message };
    throw e;
  }
  revalidatePath(`/audits/${auditId}`);
  return { ok: true };
}
