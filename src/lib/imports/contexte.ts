import { getClePseudonymisation } from '../env';
import { depsDocuments } from '../documents/contexte';
import type { DepsImports } from './service';

/** Dépendances réelles du module imports : celles des documents (stockage, antivirus) et la clé de pseudonymisation. */
export function depsImports(): DepsImports {
  return { ...depsDocuments(), clePseudonymisation: getClePseudonymisation() };
}
