import { jwtVerify, SignJWT } from 'jose';

// Jeton d'attente entre le mot de passe et le second facteur : valable 5 minutes, signé avec une clé dérivée
// DIFFÉRENTE de celle des sessions, il ne peut donc jamais servir de cookie de session.
export const DUREE_ATTENTE_MFA_SECONDES = 5 * 60;

const cle = (secret: string) => new TextEncoder().encode(`${secret}|attente-mfa`);

export async function creerJetonAttenteMfa(
  utilisateurId: string,
  secret: string,
  maintenant: Date = new Date(),
): Promise<string> {
  return new SignJWT({ p: 'mfa' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(utilisateurId)
    .setIssuedAt(maintenant)
    .setExpirationTime(Math.floor(maintenant.getTime() / 1000) + DUREE_ATTENTE_MFA_SECONDES)
    .sign(cle(secret));
}

export async function lireJetonAttenteMfa(
  jeton: string,
  secret: string,
  maintenant: Date = new Date(),
): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(jeton, cle(secret), {
      algorithms: ['HS256'],
      currentDate: maintenant,
    });
    return payload['p'] === 'mfa' && typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}
