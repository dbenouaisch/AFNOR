// Machine à états d'un document (SPEC 4.3). VALIDE et REFUSE n'existent qu'une fois le fichier envoyé au siège.
export type StatutDocument = 'BROUILLON' | 'A_VALIDER' | 'VALIDE' | 'REFUSE';

export class TransitionInterdite extends Error {
  constructor(
    readonly depuis: StatutDocument,
    readonly action: string,
  ) {
    super(`Action « ${action} » impossible : le document est ${depuis}.`);
  }
}

export interface EtatDocument {
  statut: StatutDocument;
  visibilite: 'CENTRE' | 'RESEAU_QUALITE' | 'PRIVE_QUALITE';
}

/** Nouvelle version déposée : permise sauf en attente de validation. Repart en brouillon, visibilité Centre. */
export function apresNouvelleVersion(e: EtatDocument): EtatDocument {
  if (e.statut === 'A_VALIDER')
    throw new TransitionInterdite(e.statut, 'déposer une nouvelle version');
  return { statut: 'BROUILLON', visibilite: 'CENTRE' };
}

/** « Envoyer au siège » : brouillon vers à valider, visibilité Réseau qualité. */
export function apresEnvoiAuSiege(e: EtatDocument): EtatDocument {
  if (e.statut !== 'BROUILLON') throw new TransitionInterdite(e.statut, 'envoyer au siège');
  return { statut: 'A_VALIDER', visibilite: 'RESEAU_QUALITE' };
}

export function apresValidation(e: EtatDocument): EtatDocument {
  if (e.statut !== 'A_VALIDER') throw new TransitionInterdite(e.statut, 'valider');
  return { statut: 'VALIDE', visibilite: e.visibilite };
}

export function apresRefus(e: EtatDocument, motif: string): EtatDocument {
  if (e.statut !== 'A_VALIDER') throw new TransitionInterdite(e.statut, 'refuser');
  if (!motif.trim()) throw new Error('Un refus doit être motivé.');
  return { statut: 'REFUSE', visibilite: e.visibilite };
}

const JOUR = 24 * 3600 * 1000;
export const DELAI_RENOUVELLEMENT_JOURS = 60;

/** « À renouveler » est dérivé de l'échéance, jamais stocké : échue ou à moins de 60 jours. */
export function aRenouveler(
  echeance: Date | null | undefined,
  maintenant: Date = new Date(),
): boolean {
  if (!echeance) return false;
  return echeance.getTime() - maintenant.getTime() <= DELAI_RENOUVELLEMENT_JOURS * JOUR;
}
