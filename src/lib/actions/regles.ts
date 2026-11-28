import type { StatutAction, TypeAction } from '@/generated/prisma/client';

/** Enchaînements permis (SPEC 4.1). La réouverture (CLOTUREE → OUVERTE) exige un motif et le droit du siège. */
const TRANSITIONS: Record<StatutAction, readonly StatutAction[]> = {
  OUVERTE: ['EN_COURS', 'CLOTUREE', 'ANNULEE'],
  EN_COURS: ['CLOTUREE', 'ANNULEE'],
  CLOTUREE: ['OUVERTE'],
  ANNULEE: [],
};

export class TransitionActionInterdite extends Error {}

export function verifierTransitionAction(de: StatutAction, vers: StatutAction): void {
  if (!TRANSITIONS[de].includes(vers)) {
    throw new TransitionActionInterdite(
      `Une action « ${LIBELLE_STATUT_ACTION[de]} » ne peut pas passer à « ${LIBELLE_STATUT_ACTION[vers]} ».`,
    );
  }
}

export const LIBELLE_STATUT_ACTION: Record<StatutAction, string> = {
  OUVERTE: 'Ouverte',
  EN_COURS: 'En cours',
  CLOTUREE: 'Clôturée',
  ANNULEE: 'Annulée',
};

export const LIBELLE_TYPE_ACTION: Record<TypeAction, string> = {
  CONTROLE_EFFICACITE: 'Contrôle d’efficacité',
  COMPTE_RENDU_MEDECIN: 'Compte rendu au médecin',
  RECLAMATION: 'Réclamation',
  DEPOT_PREUVE: 'Dépôt de preuve',
  AUTRE: 'Autre',
};

/** « En retard » n'est pas un état stocké : échéance passée et action ni clôturée ni annulée (SPEC 4.1, question 9). */
export function estEnRetard(
  action: { statut: StatutAction; echeance: Date },
  aujourdhui: Date,
): boolean {
  if (action.statut === 'CLOTUREE' || action.statut === 'ANNULEE') return false;
  const jour = Date.UTC(
    aujourdhui.getUTCFullYear(),
    aujourdhui.getUTCMonth(),
    aujourdhui.getUTCDate(),
  );
  return action.echeance.getTime() < jour;
}
