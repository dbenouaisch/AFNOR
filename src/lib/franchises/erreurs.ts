export class ErreurFranchise extends Error {
  constructor(
    readonly code: 'DROIT_REFUSE' | 'DONNEES_INVALIDES' | 'DOUBLON' | 'INTROUVABLE' | 'CONFLIT',
    message: string,
  ) {
    super(message);
  }
}

/** Violation d'unicité Prisma (index unique, y compris l'index partiel des possessions ouvertes). */
export function estDoublon(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: string }).code === 'P2002';
}
