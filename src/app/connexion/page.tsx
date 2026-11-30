import { titreApplication } from '@/lib/instance';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { destinationApresConnexion } from '@/lib/auth/redirection';
import { sessionBrute } from '@/lib/auth/session';
import styles from './connexion.module.css';
import { FormulaireConnexion } from './formulaire';

export const metadata: Metadata = { title: 'Connexion' };
export const dynamic = 'force-dynamic';

export default async function PageConnexion({
  searchParams,
}: {
  searchParams: Promise<{ invitation?: string; 'mot-de-passe'?: string }>;
}) {
  const { invitation, 'mot-de-passe': motDePasse } = await searchParams;
  const acteur = await sessionBrute();
  if (acteur) redirect(destinationApresConnexion(acteur));
  return (
    <div className={styles.page}>
      <section className={styles.accroche}>
        <span className={styles.marque}>
          <span aria-hidden="true" className={styles.logo}></span>
          <span>{titreApplication()}</span>
        </span>
        <div className={styles.texte}>
          <h1>Content de vous revoir</h1>
          <p>
            Retrouvez vos tâches, vos preuves et l&apos;avancement de votre centre. Chaque centre a
            son propre accès, vous ne verrez que le vôtre.
          </p>
        </div>
      </section>
      <section className={styles.panneau}>
        {motDePasse === 'change' ? (
          <p role="status">Mot de passe enregistré : connectez-vous avec le nouveau.</p>
        ) : null}
        {invitation === 'acceptee' ? (
          <p role="status">
            Invitation acceptée : connectez-vous avec votre mot de passe habituel.
          </p>
        ) : null}
        <FormulaireConnexion />
      </section>
    </div>
  );
}
