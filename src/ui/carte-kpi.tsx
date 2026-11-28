import styles from './carte-kpi.module.css';

export type TonDelta = 'ok' | 'attention' | 'danger' | 'neutre';

/** Indicateur clé : libellé, grande valeur, variation commentée. */
export function CarteKpi({
  libelle,
  valeur,
  delta,
  tonDelta = 'neutre',
}: {
  libelle: string;
  valeur: string;
  delta?: string;
  tonDelta?: TonDelta;
}) {
  return (
    <div className={styles.carte}>
      <span className={styles.libelle}>{libelle}</span>
      <span className={styles.valeur}>{valeur}</span>
      {delta ? <span className={`${styles.delta} ${styles[tonDelta]}`}>{delta}</span> : null}
    </div>
  );
}
