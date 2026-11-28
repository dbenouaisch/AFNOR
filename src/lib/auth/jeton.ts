import { jwtVerify, SignJWT } from 'jose';

export const DUREE_SESSION_SECONDES = 8 * 60 * 60;

export interface ContenuJeton {
  /** Identifiant de l'utilisateur. */
  sub: string;
  /** versionJeton de l'utilisateur au moment de la connexion : toute modification côté base invalide le jeton. */
  v: number;
}

function cle(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

export async function creerJeton(
  contenu: ContenuJeton,
  secret: string,
  maintenant: Date = new Date(),
): Promise<string> {
  return new SignJWT({ v: contenu.v })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(contenu.sub)
    .setIssuedAt(maintenant)
    .setExpirationTime(Math.floor(maintenant.getTime() / 1000) + DUREE_SESSION_SECONDES)
    .sign(cle(secret));
}

/** Renvoie le contenu si la signature et la date sont valides, sinon `null` (jamais d'exception). */
export async function lireJeton(
  jeton: string,
  secret: string,
  maintenant: Date = new Date(),
): Promise<ContenuJeton | null> {
  try {
    const { payload } = await jwtVerify(jeton, cle(secret), {
      algorithms: ['HS256'],
      currentDate: maintenant,
    });
    if (typeof payload.sub !== 'string' || typeof payload['v'] !== 'number') return null;
    return { sub: payload.sub, v: payload['v'] };
  } catch {
    return null;
  }
}
