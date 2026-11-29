import type { Metadata } from 'next';
import styles from '../connexion/connexion.module.css';
import { FormulaireOubli } from './formulaire';

export const metadata: Metadata = { title: 'Mot de passe oublié · Idéal Audition Qualité' };

export default function PageOubli() {
  return (
    <div className={styles.page}>
      <section className={styles.accroche}>
        <span className={styles.marque}>
          <span aria-hidden="true" className={styles.logo}>
            IA
          </span>
          <span>Idéal Audition · Qualité</span>
        </span>
      </section>
      <section className={styles.panneau}>
        <FormulaireOubli />
      </section>
    </div>
  );
}
