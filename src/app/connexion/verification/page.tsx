import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { lireAttenteMfa } from '@/lib/auth/session';
import styles from '../connexion.module.css';
import { FormulaireVerification } from './formulaire';

export const metadata: Metadata = { title: 'Vérification · Idéal Audition Qualité' };
export const dynamic = 'force-dynamic';

export default async function PageVerification() {
  if (!(await lireAttenteMfa())) redirect('/connexion');
  return (
    <div className={styles.page}>
      <section className={styles.panneau}>
        <FormulaireVerification />
      </section>
    </div>
  );
}
