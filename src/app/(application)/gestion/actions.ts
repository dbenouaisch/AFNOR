'use server';

import { revalidatePath } from 'next/cache';
import { exigerDroit } from '@/lib/acces/garde';
import { getCourrier, urlApplication } from '@/lib/courrier';
import { getDb } from '@/lib/db';
import {
  annulerInvitationSiege,
  changerEtatCompteSiege,
  inviterCompteSiege,
  renvoyerInvitationSiege,
} from '@/lib/equipe/comptes-siege';
import { ErreurEquipe } from '@/lib/equipe/invitations';

export interface EtatGestion {
  erreur?: string;
  ok?: string;
}

const champ = (f: FormData, nom: string) => {
  const v = f.get(nom);
  return typeof v === 'string' && v ? v : undefined;
};
const deps = () => ({ db: getDb(), courrier: getCourrier(), urlApp: urlApplication() });

async function executer(action: () => Promise<string>): Promise<EtatGestion> {
  try {
    const ok = await action();
    revalidatePath('/gestion');
    return { ok };
  } catch (e) {
    if (e instanceof ErreurEquipe) return { erreur: e.message };
    throw e;
  }
}

export async function inviterSiege(_e: EtatGestion, f: FormData): Promise<EtatGestion> {
  const acteur = await exigerDroit('COMPTE_SIEGE_GERER');
  return executer(async () => {
    const r = await inviterCompteSiege(deps(), acteur, {
      email: champ(f, 'email'),
      roleGlobal: champ(f, 'role'),
      regionId: champ(f, 'region'),
    });
    return `Invitation envoyée à ${r.email}.`;
  });
}

export async function renvoyerSiege(id: string): Promise<EtatGestion> {
  const acteur = await exigerDroit('COMPTE_SIEGE_GERER');
  return executer(async () => {
    await renvoyerInvitationSiege(deps(), acteur, id);
    return 'Invitation renvoyée.';
  });
}

export async function annulerSiege(id: string): Promise<EtatGestion> {
  const acteur = await exigerDroit('COMPTE_SIEGE_GERER');
  return executer(async () => {
    await annulerInvitationSiege(getDb(), acteur, id);
    return 'Invitation annulée.';
  });
}

export async function changerEtatSiege(id: string, actif: boolean): Promise<EtatGestion> {
  const acteur = await exigerDroit('COMPTE_SIEGE_GERER');
  return executer(async () => {
    await changerEtatCompteSiege(getDb(), acteur, id, actif);
    return actif ? 'Compte réactivé.' : 'Compte désactivé, sessions fermées.';
  });
}
