import type { ReactNode } from 'react';
import styles from './carte.module.css';

/** Grille des cartes de la page Administration (une colonne sur téléphone). */
export function Cartes({ children }: { children: ReactNode }) {
  return <div className={styles.cartes}>{children}</div>;
}

/** Une carte : section titrée par son h2, une phrase de description, puis ses contrôles et ses messages. */
export function Carte({
  id,
  titre,
  description,
  large = false,
  children,
}: {
  id: string;
  titre: string;
  description: string;
  large?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-titre`}
      className={large ? `${styles.carte} ${styles.large}` : styles.carte}
    >
      <h2 id={`${id}-titre`}>{titre}</h2>
      <p className={styles.description}>{description}</p>
      {children}
    </section>
  );
}
