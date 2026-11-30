'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigerDroit } from '@/lib/acces/garde';
import { getCourrier, urlApplication } from '@/lib/courrier';
import { getDb } from '@/lib/db';
import {
  changerEtatFranchise,
  creerFranchise,
  detacherCentre,
  ErreurFranchise,
  modifierCentre,
  modifierContact,
  modifierEmail,
  modifierIdentite,
  rattacherCentre,
  transfererCentre,
} from '@/lib/franchises/service';

export interface EtatFranchise {
  erreur?: string;
  ok?: string;
}

const champ = (f: FormData, nom: string) => {
  const v = f.get(nom);
  return typeof v === 'string' ? v : '';
};
const deps = () => ({ db: getDb(), courrier: getCourrier(), urlApp: urlApplication() });

async function executer(id: string | null, action: () => Promise<string>): Promise<EtatFranchise> {
  try {
    const ok = await action();
    revalidatePath('/franchises');
    if (id) revalidatePath(`/franchises/${id}`);
    return { ok };
  } catch (e) {
    if (e instanceof ErreurFranchise) return { erreur: e.message };
    throw e;
  }
}

export async function creer(_e: EtatFranchise, f: FormData): Promise<EtatFranchise> {
  const acteur = await exigerDroit('FRANCHISE_GERER');
  let id = '';
  const etat = await executer(null, async () => {
    id = (
      await creerFranchise(deps(), acteur, {
        prenom: champ(f, 'prenom'),
        nom: champ(f, 'nom'),
        email: champ(f, 'email'),
        telephone: champ(f, 'telephone'),
        centreIds: f.getAll('centres').filter((v): v is string => typeof v === 'string'),
      })
    ).id;
    return 'Franchisé créé.';
  });
  if (etat.erreur) return etat;
  redirect(`/franchises/${id}`);
}

export async function enregistrerContact(
  id: string,
  _e: EtatFranchise,
  f: FormData,
): Promise<EtatFranchise> {
  const acteur = await exigerDroit('FRANCHISE_GERER');
  return executer(id, async () => {
    await modifierIdentite(getDb(), acteur, id, {
      nom: champ(f, 'nom'),
      prenom: champ(f, 'prenom'),
    });
    await modifierContact(getDb(), acteur, id, {
      telephone: champ(f, 'telephone'),
      notes: champ(f, 'notes') || null,
      entreeLe: champ(f, 'entreeLe') || null,
    });
    return 'Coordonnées enregistrées.';
  });
}

export async function enregistrerEmail(
  id: string,
  _e: EtatFranchise,
  f: FormData,
): Promise<EtatFranchise> {
  const acteur = await exigerDroit('FRANCHISE_GERER');
  return executer(id, async () => {
    await modifierEmail(deps(), acteur, id, champ(f, 'email'));
    return 'Adresse modifiée. La personne a été prévenue et devra se reconnecter.';
  });
}

export async function rattacher(
  id: string,
  _e: EtatFranchise,
  f: FormData,
): Promise<EtatFranchise> {
  const acteur = await exigerDroit('FRANCHISE_GERER');
  return executer(id, async () => {
    await rattacherCentre(getDb(), acteur, id, champ(f, 'centre'), undefined, deps());
    return 'Centre rattaché : l’accès est ouvert.';
  });
}

export async function detacher(id: string, centreId: string): Promise<EtatFranchise> {
  const acteur = await exigerDroit('FRANCHISE_GERER');
  return executer(id, async () => {
    await detacherCentre(getDb(), acteur, id, centreId);
    return 'Centre détaché : l’accès est retiré.';
  });
}

export async function transferer(
  id: string,
  centreId: string,
  versId: string,
): Promise<EtatFranchise> {
  const acteur = await exigerDroit('FRANCHISE_GERER');
  return executer(id, async () => {
    await transfererCentre(getDb(), acteur, centreId, versId);
    revalidatePath(`/franchises/${versId}`);
    return 'Centre transféré. L’équipe du centre garde ses accès.';
  });
}

export async function changerEtat(id: string, actif: boolean): Promise<EtatFranchise> {
  const acteur = await exigerDroit('FRANCHISE_GERER');
  return executer(id, async () => {
    await changerEtatFranchise(getDb(), acteur, id, actif);
    return actif ? 'Franchisé réactivé.' : 'Franchisé désactivé : centres libérés, accès fermés.';
  });
}

export async function enregistrerCentre(
  franchiseId: string,
  centreId: string,
  _e: EtatFranchise,
  f: FormData,
): Promise<EtatFranchise> {
  const acteur = await exigerDroit('FRANCHISE_GERER');
  return executer(franchiseId, async () => {
    await modifierCentre(getDb(), acteur, centreId, {
      code: champ(f, 'code') || null,
      adresse: champ(f, 'adresse') || null,
      codePostal: champ(f, 'codePostal') || null,
      telephone: champ(f, 'telephone') || null,
    });
    return 'Coordonnées du centre enregistrées.';
  });
}
