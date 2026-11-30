import { z } from 'zod';

/**
 * Identité de l'installation : une installation = un client + un environnement
 * (ex. « ideal-prod », « clientb-test »). Lue via `getIdentite()`, déclarée dans `.env.example`.
 * En production, les trois variables sont obligatoires (aucun défaut silencieux).
 */
export type Identite = {
  clientId: string;
  clientNom: string;
  environnement: 'dev' | 'test' | 'prod';
};

const schemaClientId = z
  .string()
  .regex(
    /^[a-z][a-z0-9-]{1,29}$/,
    'CLIENT_ID invalide : 2 à 30 caractères, minuscules, chiffres et tirets, commençant par une lettre',
  );
const schemaNom = z.string().min(1, 'CLIENT_NOM ne doit pas être vide');
const schemaEnvironnement = z.enum(['dev', 'test', 'prod'], {
  error: 'ENVIRONNEMENT doit valoir dev, test ou prod',
});

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CLIENT_ID: schemaClientId.optional(),
  CLIENT_NOM: schemaNom.optional(),
  ENVIRONNEMENT: schemaEnvironnement.optional(),
});

export function parseIdentite(source: Record<string, string | undefined>): Identite {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new Error(`Variables d'environnement invalides :\n${z.prettifyError(result.error)}`);
  }
  const { NODE_ENV, CLIENT_ID, CLIENT_NOM, ENVIRONNEMENT } = result.data;
  if (NODE_ENV === 'production') {
    const manquantes = (
      [
        ['CLIENT_ID', CLIENT_ID],
        ['CLIENT_NOM', CLIENT_NOM],
        ['ENVIRONNEMENT', ENVIRONNEMENT],
      ] as const
    )
      .filter(([, valeur]) => valeur === undefined)
      .map(([nom]) => nom);
    if (manquantes.length > 0) {
      throw new Error(
        `Variables d'environnement invalides : ${manquantes.join(', ')} obligatoire(s) en production`,
      );
    }
  }
  return {
    clientId: CLIENT_ID ?? 'ideal',
    clientNom: CLIENT_NOM ?? 'Idéal Audition',
    // Hors production, sans ENVIRONNEMENT : « dev », y compris sous NODE_ENV=test, pour que les tests ne visent
    // jamais la racine de stockage d'une vraie installation de test (ex. /cockpit-nf518/ideal/test/).
    environnement: ENVIRONNEMENT ?? 'dev',
  };
}

let cached: Identite | undefined;

/** Lecture paresseuse et mise en cache, comme `getEnv()`. */
export function getIdentite(): Identite {
  cached ??= parseIdentite(process.env);
  return cached;
}

/** Nom unique de l'installation, ex. « clientb-test ». */
export function nomInstance(i: Identite): string {
  return `${i.clientId}-${i.environnement}`;
}

/** Titre par défaut de l'application, ex. « Client B · Qualité ». */
export function titreApplication(i: Identite = getIdentite()): string {
  return `${i.clientNom} · Qualité`;
}

/**
 * Émetteur affiché dans l'application d'authentification (TOTP), ex. « Client B Qualité ».
 * Hors production, l'environnement est ajouté (« Client B Qualité (test) ») pour distinguer les entrées.
 */
export function emetteurMfa(i: Identite = getIdentite()): string {
  const suffixe = i.environnement === 'prod' ? '' : ` (${i.environnement})`;
  return `${i.clientNom} Qualité${suffixe}`;
}
