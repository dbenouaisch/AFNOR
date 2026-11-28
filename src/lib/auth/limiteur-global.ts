import { getDb } from '../db';
import type { Limiteur } from './limitation';
import { LimiteurBase } from './limiteur-base';

const g = globalThis as unknown as { limiteurConnexion?: Limiteur };

/** Un seul limiteur par processus, stocké en base (partagé entre redémarrages et instances). */
export function limiteurConnexion(): Limiteur {
  g.limiteurConnexion ??= new LimiteurBase(getDb());
  return g.limiteurConnexion;
}
