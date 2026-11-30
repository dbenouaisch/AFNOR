/** Rôles globaux (siège) et rôles par centre. Alignés sur les enums Prisma, mais sans dépendance à la base. */
export type RoleGlobal =
  'SIEGE_QUALITE' | 'CONTROLEUR' | 'REFERENT_QUALITE' | 'DIRECTEUR_REGIONAL' | 'ADMIN';
export type RoleCentre = 'GERANT' | 'RESPONSABLE' | 'COLLABORATEUR';
export type Role = RoleGlobal | RoleCentre;

export type TypeCentre = 'FRANCHISE' | 'SUCCURSALE';

export interface AffectationActeur {
  centreId: string;
  role: RoleCentre;
}

/** L'utilisateur connecté, tel que reconstruit côté serveur à chaque requête. */
export interface Acteur {
  id: string;
  actif: boolean;
  roleGlobal?: RoleGlobal | null;
  /** Région du directeur régional. */
  regionId?: string | null;
  affectations: readonly AffectationActeur[];
}

export interface CentreRef {
  id: string;
  regionId: string;
  type: TypeCentre;
}

/** L'objet sur lequel porte la question. Les champs optionnels servent aux règles conditionnelles. */
export interface Cible {
  centre?: CentreRef;
  /** La tâche est assignée à l'acteur (collaborateur). */
  assigneAActeur?: boolean;
  /** Identifiant de l'utilisateur qui a déposé le fichier. */
  deposePar?: string;
  /** Un audit est en cours sur le centre (accès du contrôleur aux fichiers « Centre »). */
  auditEnCours?: boolean;
  /** Identifiant de l'auteur de la note. */
  auteurId?: string;
}

export const ACTIONS = [
  'COCKPIT_RESEAU',
  'SCORE_CENTRE',
  'FICHE_CENTRE',
  'VUE_CENTRE',
  'TACHE_REMPLIR',
  'ACTION_ECRIRE',
  'ACTION_LIRE',
  'ACTION_ROUVRIR',
  'FICHIER_DEPOSER',
  'FICHIER_ENVOYER_SIEGE',
  'FICHIERS_CENTRE_LIRE',
  'FICHIERS_RESEAU_LIRE',
  'PREUVE_VALIDER',
  'IMPORTS_LIRE',
  'IMPORTS_ECRIRE',
  'IMPORTS_DEPOT_MANUEL',
  'CONTROLE_CONTINU_LIRE',
  'AUDIT_MENER',
  'AUDIT_PLANIFIER',
  'AUDIT_LIRE',
  'NOTE_PARTAGEE_LIRE',
  'NOTE_PARTAGEE_ECRIRE',
  'NOTE_PRIVEE_LIRE',
  'NOTE_PRIVEE_ECRIRE',
  'EQUIPE_LIRE',
  'EQUIPE_ECRIRE',
  'GERANT_INVITER',
  'COMPTE_REINITIALISER',
  'PARCOURS_ECRIRE',
  'ADMINISTRATION_ECRIRE',
  'COMPTE_SIEGE_GERER',
  'FRANCHISE_LIRE',
  'FRANCHISE_GERER',
  'JOURNAL_OUVERTURES_LIRE',
  'REGISTRE_LIRE',
  'VERIFICATION_ECRIRE',
  'VERIFICATION_ANNULER',
  'VALIDITE_REGLER',
  'APPLICABILITE_GERER',
] as const;
export type Action = (typeof ACTIONS)[number];

/**
 * Portée d'un droit, telle que lue dans la matrice 2.2 :
 * - RESEAU : tout le réseau ;
 * - CENTRE : (c) les centres de l'affectation ;
 * - REGION : (r) les succursales de la région du directeur régional ;
 * - ASSIGNE : (a) dans ses centres, pour les tâches qui lui sont assignées ;
 * - SIENS : dans ses centres, pour les fichiers qu'il a déposés ;
 * - AUDIT : (au) tout centre, pendant un audit en cours ;
 * - SIENNES : tout le réseau, pour les notes dont il est l'auteur.
 */
export type Portee = 'RESEAU' | 'CENTRE' | 'REGION' | 'ASSIGNE' | 'SIENS' | 'AUDIT' | 'SIENNES';

export interface Droit {
  portee: Portee;
  /** Case marquée [?] dans la matrice : proposition à valider avec le métier. */
  aValider?: true;
}
