import { titreApplication } from '@/lib/instance';
import type { Metadata } from 'next';
import Link from 'next/link';
import { apercuReinitialisation } from '@/lib/auth/mot-de-passe-service';
import { getDb } from '@/lib/db';
import styles from '../../connexion/connexion.module.css';
import { FormulaireReinitialisation } from './formulaire';

export const metadata: Metadata = {
  title: 'Nouveau mot de passe',
  // Le lien contient un jeton : jamais d'indexation ni de référent transmis.
  robots: { index: false },
  referrer: 'no-referrer',
};
export const dynamic = 'force-dynamic';

export default async function PageReinitialisation({
  params,
}: {
  params: Promise<{ jeton: string }>;
}) {
  const { jeton } = await params;
  const apercu = await apercuReinitialisation(getDb(), jeton);
  return (
    <div className={styles.page}>
      <section className={styles.accroche}>
        <span className={styles.marque}>
          <span aria-hidden="true" className={styles.logo}></span>
          <span>{titreApplication()}</span>
        </span>
      </section>
      <section className={styles.panneau}>
        {apercu ? (
          <FormulaireReinitialisation jeton={jeton} email={apercu.email} />
        ) : (
          <div className={styles.form}>
            <h2>Lien invalide ou expiré</h2>
            <p>Ce lien n&apos;est plus utilisable. Vous pouvez en demander un nouveau.</p>
            <Link href="/mot-de-passe-oublie">Mot de passe oublié</Link>
          </div>
        )}
      </section>
    </div>
  );
}
