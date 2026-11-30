/** Rôles du siège et leurs libellés. Sans dépendance : utilisable dans un composant client. */
export const ROLES_SIEGE = [
  'SIEGE_QUALITE',
  'REFERENT_QUALITE',
  'CONTROLEUR',
  'DIRECTEUR_REGIONAL',
  'ADMIN',
] as const;

export const LIBELLES_ROLE_SIEGE: Record<(typeof ROLES_SIEGE)[number], string> = {
  SIEGE_QUALITE: 'Siège qualité',
  REFERENT_QUALITE: 'Référent qualité',
  CONTROLEUR: 'Contrôleur',
  DIRECTEUR_REGIONAL: 'Directeur régional',
  ADMIN: 'Administrateur',
};
