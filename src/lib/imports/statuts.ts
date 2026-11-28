import type { StatutImport } from '@/generated/prisma/client';

// Machine à états d'un import (SPEC 4.6). Une table explicite : toute autre transition est refusée.
// Les retours vers RECU permettent de remplacer un export (nouveau fichier pour la même période).
const TRANSITIONS: Record<StatutImport, readonly StatutImport[]> = {
  ATTENDU: ['RECU', 'MANQUANT'],
  MANQUANT: ['RECU'],
  RECU: ['EN_CONTROLE'],
  EN_CONTROLE: ['CONTROLE', 'REJETE'],
  CONTROLE: ['A_SURVEILLER', 'RECU'],
  A_SURVEILLER: ['CONTROLE', 'RECU'],
  REJETE: ['RECU'],
};

export class TransitionImportInterdite extends Error {
  constructor(
    readonly de: StatutImport,
    readonly vers: StatutImport,
  ) {
    super(`Transition d'import interdite : ${de} → ${vers}.`);
  }
}

export function peutPasser(de: StatutImport, vers: StatutImport): boolean {
  return TRANSITIONS[de].includes(vers);
}

export function verifierTransition(de: StatutImport, vers: StatutImport): void {
  if (!peutPasser(de, vers)) throw new TransitionImportInterdite(de, vers);
}

/** Libellés de l'écran 3 : « Terminé » = contrôlé. */
export const LIBELLE_STATUT: Record<StatutImport, string> = {
  ATTENDU: 'Attendu',
  RECU: 'Reçu',
  EN_CONTROLE: 'En contrôle',
  CONTROLE: 'Terminé',
  A_SURVEILLER: 'À surveiller',
  REJETE: 'Rejeté',
  MANQUANT: 'Manquant',
};

/** Un import qui a livré des données exploitables (compte pour « reçu cette nuit »). */
export const STATUTS_EXPLOITABLES: readonly StatutImport[] = ['CONTROLE', 'A_SURVEILLER'];
