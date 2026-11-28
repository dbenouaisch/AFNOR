import { getDb } from '../db';
import { environnementStockage, getStockage } from '../stockage';
import { AntivirusSimule } from './antivirus';
import type { DepsDocuments } from './service';

/** Dépendances réelles du module documents. L'antivirus simulé sera remplacé par ClamAV au déploiement. */
export function depsDocuments(): DepsDocuments {
  return {
    db: getDb(),
    stockage: getStockage(),
    antivirus: new AntivirusSimule(),
    environnement: environnementStockage(),
  };
}
