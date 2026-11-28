'use server';

import { revalidatePath } from 'next/cache';
import { exigerDroit } from '@/lib/acces/garde';
import {
  changerActifCentre,
  creerCentre,
  creerRegion,
  creerSociete,
  ErreurAdministration,
  modifierSeuils,
} from '@/lib/administration/service';
import { getDb } from '@/lib/db';
import { journaliser } from '@/lib/journal';
import { evaluerNuit } from '@/lib/scores/evaluation';

export interface EtatAdmin {
  erreur?: string;
  ok?: string;
}

const champ = (f: FormData, nom: string) => {
  const v = f.get(nom);
  return typeof v === 'string' ? v : '';
};

async function executer(
  ecrire: (acteur: Awaited<ReturnType<typeof exigerDroit>>) => Promise<unknown>,
  ok: string,
): Promise<EtatAdmin> {
  const acteur = await exigerDroit('ADMINISTRATION_ECRIRE');
  try {
    await ecrire(acteur);
  } catch (e) {
    if (e instanceof ErreurAdministration) return { erreur: e.message };
    throw e;
  }
  revalidatePath('/administration');
  revalidatePath('/centres');
  return { ok };
}

export async function ajouterSociete(_e: EtatAdmin, f: FormData) {
  return executer(
    (a) => creerSociete(getDb(), a, { nom: champ(f, 'nom'), type: champ(f, 'type') }),
    'Société créée.',
  );
}
export async function ajouterRegion(_e: EtatAdmin, f: FormData) {
  return executer((a) => creerRegion(getDb(), a, { nom: champ(f, 'nom') }), 'Région créée.');
}
export async function ajouterCentre(_e: EtatAdmin, f: FormData) {
  return executer(
    (a) =>
      creerCentre(getDb(), a, {
        nom: champ(f, 'nom'),
        ville: champ(f, 'ville'),
        departement: champ(f, 'departement'),
        type: champ(f, 'type'),
        societeId: champ(f, 'societeId'),
        regionId: champ(f, 'regionId'),
      }),
    'Centre créé.',
  );
}
export async function reglerSeuils(_e: EtatAdmin, f: FormData) {
  return executer(
    (a) =>
      modifierSeuils(getDb(), a, {
        aPrioriser: Number(champ(f, 'aPrioriser')),
        bienParti: Number(champ(f, 'bienParti')),
      }),
    'Seuils enregistrés.',
  );
}
export async function basculerCentre(f: FormData): Promise<void> {
  const acteur = await exigerDroit('ADMINISTRATION_ECRIRE');
  await changerActifCentre(getDb(), acteur, champ(f, 'centreId'), champ(f, 'actif') === 'true');
  revalidatePath('/administration');
  revalidatePath('/centres');
}

export async function lancerEvaluation(): Promise<void> {
  const acteur = await exigerDroit('ADMINISTRATION_ECRIRE');
  const db = getDb();
  const bilan = await evaluerNuit(db);
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'EVALUATION_LANCEE_A_LA_MAIN',
    entite: 'Evaluation',
    apres: { ...bilan },
  });
  revalidatePath('/reseau');
  revalidatePath('/administration');
}
