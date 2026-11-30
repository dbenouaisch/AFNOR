import type { Action, Droit, Role } from './types';

const RESEAU: Droit = { portee: 'RESEAU' };
const CENTRE: Droit = { portee: 'CENTRE' };
const REGION: Droit = { portee: 'REGION' };
const ASSIGNE: Droit = { portee: 'ASSIGNE' };
const SIENS: Droit = { portee: 'SIENS' };
const AUDIT: Droit = { portee: 'AUDIT' };
const SIENNES: Droit = { portee: 'SIENNES' };
const aValider = (d: Droit): Droit => ({ ...d, aValider: true });

type Matrice = Record<Action, Partial<Record<Role, Droit>>>;

/**
 * Transcription de la matrice 2.2 de SPEC.md. Une case absente signifie « aucun accès ».
 * Pour changer un droit, modifier cette table et le test correspondant, rien d'autre.
 */
export const MATRICE: Matrice = {
  COCKPIT_RESEAU: {
    SIEGE_QUALITE: RESEAU,
    REFERENT_QUALITE: RESEAU,
    CONTROLEUR: RESEAU,
    DIRECTEUR_REGIONAL: aValider(REGION),
    ADMIN: RESEAU,
  },
  SCORE_CENTRE: {
    GERANT: CENTRE,
    RESPONSABLE: CENTRE,
    SIEGE_QUALITE: RESEAU,
    REFERENT_QUALITE: RESEAU,
    CONTROLEUR: RESEAU,
    DIRECTEUR_REGIONAL: REGION,
    ADMIN: RESEAU,
  },
  FICHE_CENTRE: {
    SIEGE_QUALITE: RESEAU,
    REFERENT_QUALITE: RESEAU,
    CONTROLEUR: RESEAU,
    DIRECTEUR_REGIONAL: REGION,
    ADMIN: RESEAU,
  },
  // Le collaborateur a une vue « limitée » : la limitation du contenu relève de l'écran, pas du droit d'accès.
  VUE_CENTRE: { GERANT: CENTRE, RESPONSABLE: CENTRE, COLLABORATEUR: CENTRE },
  TACHE_REMPLIR: { GERANT: CENTRE, RESPONSABLE: CENTRE, COLLABORATEUR: ASSIGNE },
  ACTION_ECRIRE: {
    GERANT: aValider(CENTRE),
    RESPONSABLE: CENTRE,
    SIEGE_QUALITE: RESEAU,
    REFERENT_QUALITE: RESEAU,
    CONTROLEUR: RESEAU,
    DIRECTEUR_REGIONAL: aValider(REGION),
    ADMIN: RESEAU,
  },
  // Le collaborateur voit ses seules tâches : le filtre « assignées » relève du service, pas de la portée.
  ACTION_LIRE: {
    GERANT: CENTRE,
    RESPONSABLE: CENTRE,
    COLLABORATEUR: CENTRE,
    SIEGE_QUALITE: RESEAU,
    REFERENT_QUALITE: RESEAU,
    CONTROLEUR: RESEAU,
    DIRECTEUR_REGIONAL: REGION,
    ADMIN: RESEAU,
  },
  // Hypothèse : seule la qualité du siège et l'administrateur rouvrent une action clôturée (motif obligatoire).
  ACTION_ROUVRIR: { SIEGE_QUALITE: aValider(RESEAU), ADMIN: aValider(RESEAU) },
  FICHIER_DEPOSER: {
    GERANT: CENTRE,
    RESPONSABLE: CENTRE,
    COLLABORATEUR: ASSIGNE,
    SIEGE_QUALITE: RESEAU,
    REFERENT_QUALITE: RESEAU,
    ADMIN: RESEAU,
  },
  FICHIER_ENVOYER_SIEGE: { GERANT: CENTRE, RESPONSABLE: aValider(CENTRE) },
  FICHIERS_CENTRE_LIRE: {
    GERANT: CENTRE,
    RESPONSABLE: CENTRE,
    COLLABORATEUR: SIENS,
    CONTROLEUR: AUDIT,
  },
  FICHIERS_RESEAU_LIRE: {
    GERANT: CENTRE,
    RESPONSABLE: CENTRE,
    SIEGE_QUALITE: RESEAU,
    REFERENT_QUALITE: RESEAU,
    CONTROLEUR: RESEAU,
    DIRECTEUR_REGIONAL: REGION,
    ADMIN: RESEAU,
  },
  PREUVE_VALIDER: {
    SIEGE_QUALITE: RESEAU,
    REFERENT_QUALITE: RESEAU,
    CONTROLEUR: aValider(RESEAU),
    ADMIN: RESEAU,
  },
  IMPORTS_LIRE: {
    SIEGE_QUALITE: RESEAU,
    REFERENT_QUALITE: RESEAU,
    CONTROLEUR: RESEAU,
    ADMIN: RESEAU,
  },
  IMPORTS_ECRIRE: { ADMIN: RESEAU },
  IMPORTS_DEPOT_MANUEL: { SIEGE_QUALITE: RESEAU, ADMIN: RESEAU },
  CONTROLE_CONTINU_LIRE: {
    SIEGE_QUALITE: RESEAU,
    REFERENT_QUALITE: RESEAU,
    CONTROLEUR: RESEAU,
    DIRECTEUR_REGIONAL: REGION,
    ADMIN: RESEAU,
  },
  AUDIT_MENER: { CONTROLEUR: RESEAU },
  // Hypothèse : le siège qualité, le référent et l'administrateur planifient ; le centre voit ses audits (notes partagées seulement).
  AUDIT_PLANIFIER: {
    SIEGE_QUALITE: aValider(RESEAU),
    REFERENT_QUALITE: aValider(RESEAU),
    ADMIN: aValider(RESEAU),
  },
  AUDIT_LIRE: {
    GERANT: CENTRE,
    RESPONSABLE: CENTRE,
    SIEGE_QUALITE: RESEAU,
    REFERENT_QUALITE: RESEAU,
    CONTROLEUR: RESEAU,
    ADMIN: RESEAU,
  },
  NOTE_PARTAGEE_LIRE: {
    GERANT: CENTRE,
    RESPONSABLE: CENTRE,
    SIEGE_QUALITE: RESEAU,
    REFERENT_QUALITE: RESEAU,
    CONTROLEUR: RESEAU,
    ADMIN: RESEAU,
  },
  NOTE_PARTAGEE_ECRIRE: { CONTROLEUR: RESEAU },
  // Une note privée n'est jamais visible du centre : ni gérant, ni responsable, ni collaborateur.
  NOTE_PRIVEE_LIRE: {
    SIEGE_QUALITE: RESEAU,
    REFERENT_QUALITE: RESEAU,
    CONTROLEUR: RESEAU,
    ADMIN: RESEAU,
  },
  NOTE_PRIVEE_ECRIRE: { CONTROLEUR: SIENNES },
  EQUIPE_LIRE: { GERANT: CENTRE, RESPONSABLE: aValider(CENTRE) },
  EQUIPE_ECRIRE: { GERANT: CENTRE },
  // Le siège et l'administrateur invitent le gérant d'un centre (le premier accès d'un franchisé).
  GERANT_INVITER: { SIEGE_QUALITE: RESEAU, ADMIN: RESEAU },
  // Envoyer un lien de réinitialisation ou exiger un changement de mot de passe : le gérant pour son équipe (jamais un autre gérant),
  // le siège pour les comptes des centres, l'administrateur pour tous les comptes. Les cibles autorisées sont vérifiées par le service.
  COMPTE_REINITIALISER: { GERANT: CENTRE, SIEGE_QUALITE: RESEAU, ADMIN: RESEAU },
  // Question 21 du SPEC : qui renseigne les étapes ? Hypothèse : la qualité du siège et l'administrateur.
  PARCOURS_ECRIRE: {
    SIEGE_QUALITE: aValider(RESEAU),
    REFERENT_QUALITE: aValider(RESEAU),
    ADMIN: aValider(RESEAU),
  },
  ADMINISTRATION_ECRIRE: { ADMIN: RESEAU },
  // Inviter, désactiver ou réactiver un compte du siège (y compris un autre administrateur) : l'administrateur seul.
  COMPTE_SIEGE_GERER: { ADMIN: RESEAU },
  // Référentiel des franchisés : le siège qualité et l'administrateur le tiennent à jour.
  FRANCHISE_LIRE: {
    SIEGE_QUALITE: RESEAU,
    REFERENT_QUALITE: RESEAU,
    CONTROLEUR: RESEAU,
    ADMIN: RESEAU,
  },
  FRANCHISE_GERER: { SIEGE_QUALITE: RESEAU, ADMIN: RESEAU },
  JOURNAL_OUVERTURES_LIRE: {
    GERANT: CENTRE,
    RESPONSABLE: CENTRE,
    SIEGE_QUALITE: RESEAU,
    REFERENT_QUALITE: RESEAU,
    CONTROLEUR: RESEAU,
    ADMIN: RESEAU,
  },
  // Registre des vérifications, conception du 30/11/2026.
  REGISTRE_LIRE: {
    GERANT: CENTRE,
    RESPONSABLE: CENTRE,
    COLLABORATEUR: CENTRE,
    SIEGE_QUALITE: RESEAU,
    REFERENT_QUALITE: RESEAU,
    CONTROLEUR: RESEAU,
    DIRECTEUR_REGIONAL: REGION,
    ADMIN: RESEAU,
  },
  VERIFICATION_ECRIRE: {
    GERANT: CENTRE,
    RESPONSABLE: CENTRE,
    COLLABORATEUR: CENTRE,
    SIEGE_QUALITE: RESEAU,
    ADMIN: RESEAU,
  },
  VERIFICATION_ANNULER: { GERANT: CENTRE, RESPONSABLE: CENTRE },
  VALIDITE_REGLER: { SIEGE_QUALITE: RESEAU, ADMIN: RESEAU },
  APPLICABILITE_GERER: { SIEGE_QUALITE: RESEAU, ADMIN: RESEAU },
};
