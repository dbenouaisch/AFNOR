/**
 * Seul endroit où l'on construit une clé de stockage (SPEC 6.3). Une clé ne contient jamais de nom de centre,
 * de fichier ou de personne : seulement des identifiants. Toute nouvelle famille de fichiers s'ajoute ici.
 */
export const RACINE_STOCKAGE = '/cockpit-nf518';

/** Racine d'un espace `<client>/<environnement>` : `/cockpit-nf518/<client>/<environnement>/`. */
export const racineEspace = (espace: string) => `${RACINE_STOCKAGE}/${espace}/`;

export const prefixeDocuments = (espace: string) => `${racineEspace(espace)}documents/`;
export const prefixeImports = (espace: string) => `${racineEspace(espace)}imports/`;
/** Tout ce que l'application écrit pour son propre usage (sonde de santé), jamais une donnée métier. */
export const prefixeSonde = (espace: string) => `${racineEspace(espace)}sonde/`;

export function cleDocument(
  espace: string,
  centreId: string,
  documentId: string,
  version: number,
): string {
  return `${prefixeDocuments(espace)}${centreId}/${documentId}/v${version}`;
}

export function cleImport(
  espace: string,
  source: string,
  periode: string,
  importId: string,
): string {
  const [annee, mois] = [periode.slice(0, 4), periode.slice(5, 7)];
  return `${prefixeImports(espace)}${source.toLowerCase()}/${annee}/${mois}/${importId}`;
}

export const cleSonde = (espace: string, jour: string) => `${prefixeSonde(espace)}${jour}`;
