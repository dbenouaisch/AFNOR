import type { StatutAudit, StatutConstat } from '@/generated/prisma/client';
import { type SeuilsBareme, statutDuScore } from '../referentiel/bareme';

/** Enchaînements permis du cycle de vie d'un audit (SPEC 4.4). CLOTURE et ANNULE sont terminaux. */
const TRANSITIONS: Record<StatutAudit, readonly StatutAudit[]> = {
  PLANIFIE: ['EN_COURS', 'ANNULE'],
  EN_COURS: ['CLOTURE'],
  CLOTURE: [],
  ANNULE: [],
};

export class TransitionAuditInterdite extends Error {}

export function verifierTransition(de: StatutAudit, vers: StatutAudit): void {
  if (!TRANSITIONS[de].includes(vers)) {
    throw new TransitionAuditInterdite(
      `Un audit « ${LIBELLE_STATUT_AUDIT[de]} » ne peut pas passer à « ${LIBELLE_STATUT_AUDIT[vers]} ».`,
    );
  }
}

export const LIBELLE_STATUT_AUDIT: Record<StatutAudit, string> = {
  PLANIFIE: 'Planifié',
  EN_COURS: 'En cours',
  CLOTURE: 'Clôturé',
  ANNULE: 'Annulé',
};

export const LIBELLE_CONSTAT: Record<StatutConstat, string> = {
  CONFORME: 'Conforme',
  A_SURVEILLER: 'À surveiller',
  ECART: 'Écart',
  A_TRAITER: 'À traiter',
};

/** Délai maximal d'un audit ciblé après une escalade (SPEC 4.4). */
export const DELAI_AUDIT_CIBLE_JOURS = 30;

/** Constat pré-rempli depuis le score de l'engagement, avec le barème unique. Sans score : à traiter. */
export function constatDepuisScore(
  scorePct: number | null,
  seuils: SeuilsBareme,
): { statut: StatutConstat; origine: string | null } {
  if (scorePct === null) return { statut: 'A_TRAITER', origine: null };
  const origine = `Score de l'engagement : ${Math.round(scorePct)} %`;
  switch (statutDuScore(scorePct, seuils)) {
    case 'BIEN_PARTI':
      return { statut: 'CONFORME', origine };
    case 'ON_Y_VA':
      return { statut: 'A_SURVEILLER', origine };
    case 'A_PRIORISER':
      return { statut: 'ECART', origine };
  }
}

/** Points de contrôle provisoires. Cinq pour « Contrôle d'efficacité et suivi » (prototype), un point générique sinon. */
export const POINTS_GENERIQUE = "Les pratiques et les preuves de l'engagement sont conformes.";
export const POINTS_EFFICACITE = [
  'Les séances de contrôle sont planifiées de façon systématique.',
  'Les séances à 6 mois sont réalisées dans le délai.',
  'Les résultats des contrôles sont tracés dans le dossier.',
  'Les écarts constatés donnent lieu à une action corrective.',
  "L'efficacité des actions correctives est suivie.",
];
