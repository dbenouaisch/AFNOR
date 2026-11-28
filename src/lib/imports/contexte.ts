import { getClePseudonymisation } from '../env';
import { AntivirusSimule } from '../documents/antivirus';
import { getDb } from '../db';
import { environnementStockage, getStockage } from '../stockage';
import type { DepsImports } from './service';

/** Dépendances réelles du module imports (antivirus simulé, remplacé par ClamAV au déploiement). */
export function depsImports(): DepsImports {
  return {
    db: getDb(),
    stockage: getStockage(),
    antivirus: new AntivirusSimule(),
    environnement: environnementStockage(),
    clePseudonymisation: getClePseudonymisation(),
  };
}
