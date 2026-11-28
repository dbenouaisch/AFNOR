import { hash, verify } from '@node-rs/argon2';

// Argon2id (valeurs par défaut de @node-rs/argon2 : 19 Mio, 2 passes, 1 voie, minimum recommandé par l'OWASP).
const ARGON2ID = 2;

export const LONGUEUR_MINIMALE = 12;
export const LONGUEUR_MAXIMALE = 128;

/** Politique volontairement simple (mot de passe simple, question 26) : longueur seulement. */
export function verifierPolitique(motDePasse: string): string | null {
  if (motDePasse.length < LONGUEUR_MINIMALE) {
    return `Le mot de passe doit contenir au moins ${LONGUEUR_MINIMALE} caractères.`;
  }
  if (motDePasse.length > LONGUEUR_MAXIMALE) {
    return `Le mot de passe ne doit pas dépasser ${LONGUEUR_MAXIMALE} caractères.`;
  }
  return null;
}

export function hacherMotDePasse(motDePasse: string): Promise<string> {
  return hash(motDePasse, { algorithm: ARGON2ID });
}

export async function verifierMotDePasse(empreinte: string, motDePasse: string): Promise<boolean> {
  if (motDePasse.length > LONGUEUR_MAXIMALE) return false;
  try {
    return await verify(empreinte, motDePasse);
  } catch {
    return false;
  }
}
