import type { ReactNode } from 'react';
import styles from './carte.module.css';

/** Grille de cartes : une colonne sur téléphone, deux sur grand écran. */
export function Cartes({ children }: { children: ReactNode }) {
  return <div className={styles.cartes}>{children}</div>;
}

/**
 * Carte thématique (standard du design system) : un bloc cohérent, titré par un h2, une phrase de
 * description, un badge de statut facultatif (une `Pastille`), puis ses contrôles et ses messages.
 * À réserver aux regroupements utiles : pas de carte autour d'un champ isolé.
 */
export function Carte({
  id,
  titre,
  description,
  statut,
  large = false,
  children,
}: {
  id: string;
  titre: string;
  description?: string;
  statut?: ReactNode;
  large?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-titre`}
      className={large ? `${styles.carte} ${styles.large}` : styles.carte}
    >
      <header className={styles.entete}>
        <h2 id={`${id}-titre`}>{titre}</h2>
        {statut ? <span className={styles.statut}>{statut}</span> : null}
      </header>
      {description ? <p className={styles.description}>{description}</p> : null}
      {children}
    </section>
  );
}
