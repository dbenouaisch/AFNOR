import { z } from 'zod';

/**
 * Variables d'environnement validées. Toute lecture de `process.env` dans l'application
 * passe par `getEnv()` (règle du projet : aucun secret en dur, tout est déclaré ici et
 * dans `.env.example`).
 */
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
});

export type Env = z.infer<typeof schema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new Error(`Variables d'environnement invalides :\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

let cached: Env | undefined;

/** Lecture paresseuse : le build Next.js n'a pas besoin des variables d'exécution. */
export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}

const schemaSession = z.object({
  // Clé de signature des cookies de session (HS256). Au moins 32 caractères aléatoires :
  // openssl rand -base64 48. Changer la valeur déconnecte tout le monde.
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET doit contenir au moins 32 caractères'),
});

export function parseSessionSecret(source: Record<string, string | undefined>): string {
  const result = schemaSession.safeParse(source);
  if (!result.success) {
    throw new Error(`Variables d'environnement invalides :\n${z.prettifyError(result.error)}`);
  }
  return result.data.SESSION_SECRET;
}

/** Lue à part de `getEnv()` : seules les requêtes authentifiées en ont besoin (pas les migrations ni le seed). */
export function getSessionSecret(): string {
  return parseSessionSecret(process.env);
}

const schemaPseudonymisation = z.object({
  // Clé HMAC de pseudonymisation des dossiers patients. Secrète, hors base, 32 caractères minimum :
  // openssl rand -base64 48. La perdre ou la changer rend les codes de dossier incomparables.
  PSEUDONYMISATION_CLE: z
    .string()
    .min(32, 'PSEUDONYMISATION_CLE doit contenir au moins 32 caractères'),
});

/** Lue à part : seuls les imports en ont besoin. */
export function getClePseudonymisation(): string {
  const r = schemaPseudonymisation.safeParse(process.env);
  if (!r.success)
    throw new Error(`Variables d'environnement invalides :\n${z.prettifyError(r.error)}`);
  return r.data.PSEUDONYMISATION_CLE;
}
