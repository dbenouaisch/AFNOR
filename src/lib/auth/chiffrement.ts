import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

// Chiffrement AES-256-GCM des secrets stockés en base (secret TOTP, secrets des réglages). La clé dérive de
// SESSION_SECRET : la changer rend les secrets illisibles, l'administrateur doit alors réinitialiser le double
// facteur (ADR 0008) et ressaisir les secrets des réglages.
// `usage` sert d'« info » HKDF : une clé distincte par usage. 'secret-mfa' par défaut, pour relire l'existant.

export type UsageChiffrement = 'secret-mfa' | 'reglages';

function cle(secret: string, usage: UsageChiffrement): Buffer {
  return Buffer.from(hkdfSync('sha256', secret, 'cockpit-nf518', usage, 32));
}

export function chiffrer(
  clair: string,
  secret: string,
  usage: UsageChiffrement = 'secret-mfa',
): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', cle(secret, usage), iv);
  const donnees = Buffer.concat([c.update(clair, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), donnees].map((b) => b.toString('base64')).join('.');
}

export function dechiffrer(
  chiffre: string,
  secret: string,
  usage: UsageChiffrement = 'secret-mfa',
): string {
  const [iv, tag, donnees] = chiffre.split('.').map((p) => Buffer.from(p, 'base64'));
  if (!iv || !tag || !donnees) throw new Error('Secret chiffré invalide.');
  const d = createDecipheriv('aes-256-gcm', cle(secret, usage), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(donnees), d.final()]).toString('utf8');
}
