import type { ReactNode } from 'react';
import styles from './pastille.module.css';

export type VariantePastille =
  'ok' | 'attention' | 'danger' | 'info' | 'doux' | 'neutre' | 'marine';

/** Pastille de statut (Conforme, Écart, Validé…). La couleur ne porte jamais seule le sens : le texte reste obligatoire. */
export function Pastille({
  variante = 'info',
  children,
}: {
  variante?: VariantePastille;
  children: ReactNode;
}) {
  return <span className={`${styles.pastille} ${styles[variante]}`}>{children}</span>;
}
