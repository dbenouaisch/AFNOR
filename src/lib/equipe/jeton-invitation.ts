import { createHash, randomBytes } from 'node:crypto';

/** Durée de validité d'une invitation (SPEC 4.7, à confirmer avec le client). */
export const VALIDITE_INVITATION_JOURS = 7;

/** Jeton aléatoire de 256 bits, à mettre dans le lien envoyé. Il n'est jamais stocké. */
export function genererJeton(): string {
  return randomBytes(32).toString('base64url');
}

/** Empreinte stockée en base : un vol de la base ne donne aucun lien utilisable. */
export function empreinteJeton(jeton: string): string {
  return createHash('sha256').update(jeton).digest('hex');
}

export function dateExpiration(depuis: Date = new Date()): Date {
  return new Date(depuis.getTime() + VALIDITE_INVITATION_JOURS * 24 * 60 * 60 * 1000);
}

export type StatutAffiche = 'ENVOYEE' | 'ACCEPTEE' | 'ANNULEE' | 'EXPIREE';

/** « Expirée » se déduit de la date : une invitation envoyée dont le délai est dépassé. */
export function statutEffectif(
  i: { statut: 'ENVOYEE' | 'ACCEPTEE' | 'ANNULEE'; expireLe: Date },
  maintenant: Date = new Date(),
): StatutAffiche {
  if (i.statut === 'ENVOYEE' && i.expireLe.getTime() <= maintenant.getTime()) return 'EXPIREE';
  return i.statut;
}
