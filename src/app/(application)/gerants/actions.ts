'use server';

import { revalidatePath } from 'next/cache';
import { exigerDroit } from '@/lib/acces/garde';
import { getCourrier, urlApplication } from '@/lib/courrier';
import { getDb } from '@/lib/db';
import {
  inviterGerants,
  lireListeGerants,
  renvoyerInvitationGerant,
  type ResultatLigne,
} from '@/lib/equipe/gerants';
import { annulerInvitation, ErreurEquipe } from '@/lib/equipe/invitations';

export interface EtatGerants {
  erreur?: string;
  ok?: string;
  resultats?: ResultatLigne[];
}

const champ = (f: FormData, nom: string) => {
  const v = f.get(nom);
  return typeof v === 'string' ? v : '';
};
const deps = () => ({ db: getDb(), courrier: getCourrier(), urlApp: urlApplication() });

async function executer(action: () => Promise<EtatGerants>): Promise<EtatGerants> {
  try {
    const r = await action();
    revalidatePath('/gerants');
    return r;
  } catch (e) {
    if (e instanceof ErreurEquipe) return { erreur: e.message };
    throw e;
  }
}

function resumer(resultats: ResultatLigne[]): EtatGerants {
  const envoyees = resultats.filter((r) => r.etat === 'ENVOYEE').length;
  return {
    ok: `${envoyees} invitation(s) envoyée(s) sur ${resultats.length}.`,
    resultats: resultats.filter((r) => r.etat === 'ERREUR'),
  };
}

/** Une invitation : le centre (par son nom) et l'adresse du gérant. */
export async function inviterUnGerant(_e: EtatGerants, f: FormData): Promise<EtatGerants> {
  const acteur = await exigerDroit('GERANT_INVITER');
  return executer(async () =>
    resumer(
      await inviterGerants(deps(), acteur, [
        { centre: champ(f, 'centre'), email: champ(f, 'email') },
      ]),
    ),
  );
}

/** Une liste « centre;e-mail », une ligne par gérant (collée ou lue dans un fichier .csv). */
export async function inviterListeGerants(_e: EtatGerants, f: FormData): Promise<EtatGerants> {
  const acteur = await exigerDroit('GERANT_INVITER');
  let texte = champ(f, 'liste');
  const fichier = f.get('fichier');
  if (fichier instanceof File && fichier.size > 0) {
    if (fichier.size > 200_000) return { erreur: 'Fichier trop volumineux.' };
    texte = await fichier.text();
  }
  return executer(async () =>
    resumer(await inviterGerants(deps(), acteur, lireListeGerants(texte))),
  );
}

export async function renvoyerGerant(id: string): Promise<EtatGerants> {
  const acteur = await exigerDroit('GERANT_INVITER');
  return executer(async () => {
    await renvoyerInvitationGerant(deps(), acteur, id);
    return { ok: 'Invitation renvoyée.' };
  });
}

export async function annulerGerant(id: string): Promise<EtatGerants> {
  const acteur = await exigerDroit('GERANT_INVITER');
  return executer(async () => {
    await annulerInvitation(getDb(), acteur, id);
    return { ok: 'Invitation annulée.' };
  });
}
