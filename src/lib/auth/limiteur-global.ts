import { LimiteurTentatives } from './limitation';

const g = globalThis as unknown as { limiteurConnexion?: LimiteurTentatives };

/** Un seul limiteur par processus (conservé au rechargement à chaud en développement). */
export function limiteurConnexion(): LimiteurTentatives {
  g.limiteurConnexion ??= new LimiteurTentatives();
  return g.limiteurConnexion;
}
