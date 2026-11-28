import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// TOTP (RFC 6238) : HMAC-SHA1, pas de 30 s, 6 chiffres. Implémenté avec la cryptographie de Node pour ne pas
// ajouter de dépendance (ADR 0008). Compatible avec les applications d'authentification courantes.

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const PAS_SECONDES = 30;

export function encoderBase32(octets: Buffer): string {
  let bits = 0;
  let valeur = 0;
  let s = '';
  for (const o of octets) {
    valeur = (valeur << 8) | o;
    bits += 8;
    while (bits >= 5) {
      s += ALPHABET[(valeur >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) s += ALPHABET[(valeur << (5 - bits)) & 31];
  return s;
}

export function decoderBase32(texte: string): Buffer {
  let bits = 0;
  let valeur = 0;
  const sortie: number[] = [];
  for (const c of texte.replace(/[\s=]/g, '').toUpperCase()) {
    const i = ALPHABET.indexOf(c);
    if (i < 0) throw new Error('Secret invalide.');
    valeur = (valeur << 5) | i;
    bits += 5;
    if (bits >= 8) {
      sortie.push((valeur >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(sortie);
}

export function genererSecretTotp(): string {
  return encoderBase32(randomBytes(20));
}

export function pasCourant(maintenant: number = Date.now()): number {
  return Math.floor(maintenant / 1000 / PAS_SECONDES);
}

export function codeTotp(secretBase32: string, pas: number): string {
  const compteur = Buffer.alloc(8);
  compteur.writeBigUInt64BE(BigInt(pas));
  const h = createHmac('sha1', decoderBase32(secretBase32)).update(compteur).digest();
  const o = h[h.length - 1]! & 15;
  const n =
    ((h[o]! & 127) << 24) |
    ((h[o + 1]! & 255) << 16) |
    ((h[o + 2]! & 255) << 8) |
    (h[o + 3]! & 255);
  return String(n % 1_000_000).padStart(6, '0');
}

/**
 * Renvoie le pas correspondant au code (tolérance d'un pas de chaque côté pour l'écart d'horloge), ou `null`.
 * Un pas inférieur ou égal à `dernierPas` est refusé : un code déjà utilisé ne rejoue pas.
 */
export function verifierTotp(
  secretBase32: string,
  code: string,
  maintenant: number = Date.now(),
  dernierPas: number | null = null,
): number | null {
  const propre = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(propre)) return null;
  const centre = pasCourant(maintenant);
  for (const pas of [centre - 1, centre, centre + 1]) {
    if (dernierPas !== null && pas <= dernierPas) continue;
    const attendu = Buffer.from(codeTotp(secretBase32, pas));
    if (timingSafeEqual(attendu, Buffer.from(propre))) return pas;
  }
  return null;
}

export function uriOtpauth(secretBase32: string, compte: string, emetteur: string): string {
  const e = encodeURIComponent(emetteur);
  return `otpauth://totp/${e}:${encodeURIComponent(compte)}?secret=${secretBase32}&issuer=${e}&algorithm=SHA1&digits=6&period=${PAS_SECONDES}`;
}
