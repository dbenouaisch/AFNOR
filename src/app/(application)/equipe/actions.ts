'use server';

import { revalidatePath } from 'next/cache';
import { exigerDroit } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import { getIdentite } from '@/lib/instance';
import { getCourrier, urlApplication } from '@/lib/courrier';
import { envoyerCourrierInvitation } from '@/lib/equipe/courrier-invitation';
import {
  ErreurEquipe,
  annulerInvitation,
  creerInvitation,
  renvoyerInvitation,
  type InvitationCreee,
} from '@/lib/equipe/invitations';
import { changerRole, retirerAcces } from '@/lib/equipe/service';

export interface EtatEquipe {
  erreur?: string;
  ok?: string;
}

const champ = (f: FormData, nom: string) => {
  const v = f.get(nom);
  return typeof v === 'string' ? v : '';
};

async function expedier(
  acteur: Awaited<ReturnType<typeof exigerDroit>>,
  inv: InvitationCreee,
  role: 'GERANT' | 'RESPONSABLE' | 'COLLABORATEUR',
  centreIds: string[],
): Promise<EtatEquipe> {
  const db = getDb();
  const centres = await db.centre.findMany({ where: { id: { in: centreIds } } });
  try {
    await envoyerCourrierInvitation(getCourrier(), {
      a: inv.email,
      jeton: inv.jeton,
      urlApp: urlApplication(),
      role,
      centres: centres.map((c) => c.nom),
      inviteParNom: `${acteur.prenom} ${acteur.nom}`,
      nomClient: getIdentite().clientNom,
      expireLe: inv.expireLe,
    });
  } catch {
    // L'invitation existe : le gérant peut la renvoyer depuis la liste.
    return {
      erreur: 'L’invitation est créée mais l’e-mail n’a pas pu partir. Utilisez « Renvoyer ».',
    };
  }
  return { ok: `Invitation envoyée à ${inv.email}.` };
}

async function executer(action: () => Promise<EtatEquipe | void>, ok: string): Promise<EtatEquipe> {
  let retour: EtatEquipe | void;
  try {
    retour = await action();
  } catch (e) {
    if (e instanceof ErreurEquipe) return { erreur: e.message };
    throw e;
  }
  revalidatePath('/equipe');
  return retour ?? { ok };
}

export async function inviter(_e: EtatEquipe, f: FormData): Promise<EtatEquipe> {
  const acteur = await exigerDroit('EQUIPE_ECRIRE');
  const centreIds = f.getAll('centreIds').filter((v): v is string => typeof v === 'string');
  const role = champ(f, 'role');
  return executer(async () => {
    const inv = await creerInvitation(getDb(), acteur, {
      email: champ(f, 'email'),
      role,
      centreIds,
    });
    return expedier(acteur, inv, role as 'GERANT' | 'RESPONSABLE' | 'COLLABORATEUR', centreIds);
  }, '');
}

export async function renvoyer(f: FormData): Promise<void> {
  const acteur = await exigerDroit('EQUIPE_ECRIRE');
  const id = champ(f, 'id');
  await executer(async () => {
    const inv = await renvoyerInvitation(getDb(), acteur, id);
    const ligne = await getDb().invitation.findUniqueOrThrow({ where: { id } });
    return expedier(acteur, inv, ligne.role, ligne.centreIds);
  }, '');
}

export async function annuler(f: FormData): Promise<void> {
  const acteur = await exigerDroit('EQUIPE_ECRIRE');
  await executer(() => annulerInvitation(getDb(), acteur, champ(f, 'id')), 'Invitation annulée.');
}

export async function modifierRole(f: FormData): Promise<void> {
  const acteur = await exigerDroit('EQUIPE_ECRIRE');
  await executer(
    () =>
      changerRole(getDb(), acteur, {
        utilisateurId: champ(f, 'utilisateurId'),
        centreId: champ(f, 'centreId'),
        role: champ(f, 'role'),
      }),
    'Rôle modifié.',
  );
}

export async function retirer(f: FormData): Promise<void> {
  const acteur = await exigerDroit('EQUIPE_ECRIRE');
  await executer(
    () =>
      retirerAcces(getDb(), acteur, {
        utilisateurId: champ(f, 'utilisateurId'),
        centreId: champ(f, 'centreId'),
      }),
    'Accès retiré.',
  );
}
