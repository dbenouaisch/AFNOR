import { createHmac } from 'node:crypto';

// Pseudonymisation par HMAC-SHA256 avec une clé secrète hors base (SPEC 6, ADR 0007). La référence
// d'origine n'est jamais stockée : seulement son empreinte, stable pour un même centre et une même clé.
// Changer la clé change tous les codes : elle est donc à conserver comme un secret de production.

export function empreinteReference(cle: string, centreId: string, reference: string): string {
  return createHmac('sha256', cle).update(`ref|${centreId}|${reference}`).digest('hex');
}

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Code lisible `P-XXXXXXXXXX` (50 bits) dérivé de l'empreinte : stable, sans lien lisible avec la référence. */
export function codeDossier(cle: string, empreinte: string): string {
  const octets = createHmac('sha256', cle).update(`code|${empreinte}`).digest();
  let s = '';
  for (let i = 0; i < 10; i++) s += ALPHABET[octets[i]! % 32];
  return `P-${s}`;
}
