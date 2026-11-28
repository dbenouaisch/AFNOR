import styles from './barre-progression.module.css';

export type TonBarre = 'ok' | 'attention' | 'danger' | 'marine' | 'orange';

/** Borne une valeur entre 0 et 100 (une valeur non numérique donne 0). */
export function borner(valeur: number): number {
  if (!Number.isFinite(valeur)) return 0;
  return Math.min(100, Math.max(0, valeur));
}

/** Barre de progression avec repère d'objectif (90 % par défaut, comme dans le prototype). */
export function BarreProgression({
  valeur,
  libelle,
  repere = 90,
  ton = 'marine',
}: {
  valeur: number;
  libelle: string;
  repere?: number | null;
  ton?: TonBarre;
}) {
  const v = borner(valeur);
  return (
    <div
      className={styles.piste}
      role="progressbar"
      aria-label={libelle}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v)}
    >
      <span className={`${styles.remplissage} ${styles[ton]}`} style={{ width: `${v}%` }} />
      {repere === null ? null : (
        <span className={styles.repere} style={{ left: `${borner(repere)}%` }} aria-hidden="true" />
      )}
    </div>
  );
}
