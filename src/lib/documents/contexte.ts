import { getDb } from '../db';
import { espaceEffectif } from '../reglages/dropbox';
import { getStockage } from '../stockage';
import { creerAntivirus } from './clamav';
import type { DepsDocuments } from './service';

/**
 * Dépendances réelles du module documents. ClamAV si CLAMAV_HOST est défini, sinon antivirus simulé
 * (développement seulement). L'espace des nouveaux dépôts inclut le sous-dossier réglé par l'administrateur.
 */
export async function depsDocuments(): Promise<DepsDocuments> {
  const db = getDb();
  return {
    db,
    stockage: getStockage(),
    antivirus: creerAntivirus(),
    espace: await espaceEffectif(db),
  };
}
