import { getDb } from '../db';
import { environnementStockage, getStockage } from '../stockage';
import { creerAntivirus } from './clamav';
import type { DepsDocuments } from './service';

/** Dépendances réelles du module documents. ClamAV si CLAMAV_HOST est défini, sinon antivirus simulé (développement seulement). */
export function depsDocuments(): DepsDocuments {
  return {
    db: getDb(),
    stockage: getStockage(),
    antivirus: creerAntivirus(),
    environnement: environnementStockage(),
  };
}
