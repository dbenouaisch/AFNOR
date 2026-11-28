import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

// Chiffrement AES-256-GCM des secrets stockés en base (secret TOTP). La clé dérive de SESSION_SECRET :
// la changer rend les secrets illisibles, l'administrateur doit alors réinitialiser le double facteur (ADR 0008).

function cle(secret: string): Buffer {
  return Buffer.from(hkdfSync('sha256', secret, 'cockpit-nf518', 'secret-mfa', 32));
}

export function chiffrer(clair: string, secret: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', cle(secret), iv);
  const donnees = Buffer.concat([c.update(clair, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), donnees].map((b) => b.toString('base64')).join('.');
}

export function dechiffrer(chiffre: string, secret: string): string {
  const [iv, tag, donnees] = chiffre.split('.').map((p) => Buffer.from(p, 'base64'));
  if (!iv || !tag || !donnees) throw new Error('Secret chiffré invalide.');
  const d = createDecipheriv('aes-256-gcm', cle(secret), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(donnees), d.final()]).toString('utf8');
}
