import type { Acteur } from '../droits';
import { mfaManquante } from './mfa-regle';

export const ROUTES = {
  connexion: '/connexion',
  securite: '/securite',
  verification: '/connexion/verification',
  reseau: '/reseau',
  mesCentres: '/mes-centres',
  accesRefuse: '/acces-refuse',
  centre: (id: string) => `/centres/${id}`,
} as const;

/**
 * Page d'arrivée après la connexion (SPEC 2.3). Rôle global d'abord (siège, contrôleur, etc. : cockpit réseau),
 * puis rôles de centre : un gérant choisit parmi ses centres, un responsable ou un collaborateur arrive sur son centre.
 * Collaborateur, directeur régional et référent ne sont pas précisés par la spec : hypothèses validées avec le client
 * (centre pour le collaborateur, cockpit réseau pour les rôles globaux).
 */
export function destinationApresConnexion(
  acteur: Acteur & { mfaActif?: boolean; changerMotDePasseRequis?: boolean },
): string {
  if (mfaManquante(acteur) || acteur.changerMotDePasseRequis) return ROUTES.securite;
  if (acteur.roleGlobal) return ROUTES.reseau;
  const { affectations } = acteur;
  if (affectations.some((a) => a.role === 'GERANT')) return ROUTES.mesCentres;
  const premiere = affectations[0];
  return premiere ? ROUTES.centre(premiere.centreId) : ROUTES.accesRefuse;
}

const LIBELLES_GLOBAUX = {
  SIEGE_QUALITE: 'Siège qualité',
  CONTROLEUR: 'Contrôleur',
  REFERENT_QUALITE: 'Référent qualité',
  DIRECTEUR_REGIONAL: 'Directeur régional',
  ADMIN: 'Administrateur',
} as const;

/** Libellé affiché dans l'en-tête (« Franchisé · 3 centres », « Responsable de centre », etc.). */
export function libelleRole(acteur: Acteur): string {
  if (acteur.roleGlobal) return LIBELLES_GLOBAUX[acteur.roleGlobal];
  const gerees = acteur.affectations.filter((a) => a.role === 'GERANT').length;
  if (gerees > 0) return `Franchisé · ${gerees} centre${gerees > 1 ? 's' : ''}`;
  if (acteur.affectations.some((a) => a.role === 'RESPONSABLE')) return 'Responsable de centre';
  if (acteur.affectations.length > 0) return 'Collaborateur';
  return 'Sans accès';
}
