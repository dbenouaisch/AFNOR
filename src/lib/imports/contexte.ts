import { getClePseudonymisation } from '../env';
import { creerAntivirus } from '../documents/clamav';
import { getDb } from '../db';
import { environnementStockage, getStockage } from '../stockage';
import type { DepsImports } from './service';

/** Dépendances réelles du module imports (ClamAV en production). */
export function depsImports(): DepsImports {
  return {
    db: getDb(),
    stockage: getStockage(),
    antivirus: creerAntivirus(),
    environnement: environnementStockage(),
    clePseudonymisation: getClePseudonymisation(),
  };
}
