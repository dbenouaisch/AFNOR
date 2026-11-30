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
import {
  deconnecterDropbox as deconnecterDropboxService,
  modifierDropbox,
  revenirDropboxServeur,
  testerDropbox,
} from '@/lib/reglages/dropbox';
import {
  enregistrerMessagerie,
  envoyerTest,
  revenirMessagerieServeur,
} from '@/lib/reglages/messagerie';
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
        regionId: champ(f, 'regionId') || undefined,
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

// --- Réglages de l'installation (cartes « E-mails et notifications » et « Intégrations et stockage ») ---
// Les services lèvent des erreurs en français destinées à l'administrateur (validation, verrouillage, droits) ;
// les erreurs spécialisées (base de données, redirections de Next) ne sont pas affichées telles quelles.
async function executerReglage(
  ecrire: (acteur: Awaited<ReturnType<typeof exigerDroit>>) => Promise<EtatAdmin | void>,
  ok: string,
): Promise<EtatAdmin> {
  const acteur = await exigerDroit('ADMINISTRATION_ECRIRE');
  let etat: EtatAdmin | void;
  try {
    etat = await ecrire(acteur);
  } catch (e) {
    if (e instanceof Error && e.constructor === Error) {
      return { erreur: e.message };
    }
    throw e;
  }
  revalidatePath('/administration');
  return etat ?? { ok };
}

function donneesMessagerie(f: FormData) {
  const port = champ(f, 'port').trim();
  return {
    hote: champ(f, 'hote'),
    port: port === '' ? undefined : Number(port),
    chiffrement: champ(f, 'chiffrement'),
    identifiant: champ(f, 'identifiant'),
    adresseExpediteur: champ(f, 'adresseExpediteur'),
    nomExpediteur: champ(f, 'nomExpediteur'),
    adresseReponse: champ(f, 'adresseReponse'),
  };
}

/** Champ mot de passe vide : le mot de passe enregistré est conservé (même serveur, port et identifiant). */
const motDePasse = (f: FormData) => champ(f, 'motDePasse') || undefined;

export async function reglerMessagerie(_e: EtatAdmin, f: FormData) {
  return executerReglage(
    (a) => enregistrerMessagerie(getDb(), a, donneesMessagerie(f), motDePasse(f)),
    'Réglages de messagerie enregistrés.',
  );
}

export async function testerMessagerie(_e: EtatAdmin, f: FormData): Promise<EtatAdmin> {
  const acteur = await exigerDroit('ADMINISTRATION_ECRIRE');
  const r = await envoyerTest(getDb(), acteur, donneesMessagerie(f), motDePasse(f));
  return r.ok
    ? { ok: 'E-mail de test envoyé à votre adresse. Vérifiez votre boîte de réception.' }
    : { erreur: r.erreur };
}

export async function revenirMessagerie(): Promise<EtatAdmin> {
  return executerReglage(
    (a) => revenirMessagerieServeur(getDb(), a),
    'Réglages supprimés : la configuration du serveur s’applique.',
  );
}

export async function reglerDropbox(_e: EtatAdmin, f: FormData) {
  return executerReglage(
    (a) =>
      modifierDropbox(getDb(), a, {
        sousDossier: champ(f, 'sousDossier').trim(),
        actif: champ(f, 'actif') === 'true',
      }),
    'Réglages Dropbox enregistrés.',
  );
}

export async function testerConnexionDropbox(): Promise<EtatAdmin> {
  return executerReglage(async (a) => {
    const r = await testerDropbox(getDb(), a);
    return r.ok ? { ok: r.message } : { erreur: r.message };
  }, '');
}

export async function deconnecterDropbox(): Promise<EtatAdmin> {
  return executerReglage(
    (a) => deconnecterDropboxService(getDb(), a),
    'Dropbox déconnecté : le jeton enregistré a été supprimé.',
  );
}

export async function revenirDropbox(): Promise<EtatAdmin> {
  return executerReglage(
    (a) => revenirDropboxServeur(getDb(), a),
    'Réglages Dropbox supprimés : la configuration du serveur s’applique.',
  );
}
