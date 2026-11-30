import { titreApplication } from '@/lib/instance';
import type { Metadata } from 'next';
import styles from '../connexion/connexion.module.css';
import { FormulaireOubli } from './formulaire';

export const metadata: Metadata = { title: 'Mot de passe oublié' };
export const dynamic = 'force-dynamic';

export default function PageOubli() {
  return (
    <div className={styles.page}>
      <section className={styles.accroche}>
        <span className={styles.marque}>
          <span aria-hidden="true" className={styles.logo}></span>
          <span>{titreApplication()}</span>
        </span>
      </section>
      <section className={styles.panneau}>
        <FormulaireOubli />
      </section>
    </div>
  );
}
