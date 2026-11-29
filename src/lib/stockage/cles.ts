/**
 * Seul endroit où l'on construit une clé de stockage (SPEC 6.3). Une clé ne contient jamais de nom de centre,
 * de fichier ou de personne : seulement des identifiants. Toute nouvelle famille de fichiers s'ajoute ici.
 */
export const RACINE_STOCKAGE = '/cockpit-nf518';

const racine = (env: string) => `${RACINE_STOCKAGE}/${env}`;

export const prefixeDocuments = (env: string) => `${racine(env)}/documents/`;
export const prefixeImports = (env: string) => `${racine(env)}/imports/`;
/** Tout ce que l'application écrit pour son propre usage (sonde de santé), jamais une donnée métier. */
export const prefixeSonde = (env: string) => `${racine(env)}/sonde/`;

export function cleDocument(
  env: string,
  centreId: string,
  documentId: string,
  version: number,
): string {
  return `${prefixeDocuments(env)}${centreId}/${documentId}/v${version}`;
}

export function cleImport(env: string, source: string, periode: string, importId: string): string {
  const [annee, mois] = [periode.slice(0, 4), periode.slice(5, 7)];
  return `${prefixeImports(env)}${source.toLowerCase()}/${annee}/${mois}/${importId}`;
}

export const cleSonde = (env: string, jour: string) => `${prefixeSonde(env)}${jour}`;
