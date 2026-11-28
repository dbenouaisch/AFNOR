import styles from '../coquille.module.css';

export const metadata = { title: 'Accès refusé · Idéal Audition Qualité' };

export default function PageAccesRefuse() {
  return (
    <header className={styles.entetePage}>
      <h1>Accès refusé</h1>
      <span className={styles.sousTitre}>
        Votre compte n&apos;a pas accès à cette page. Si vous pensez que c&apos;est une erreur,
        contactez l&apos;administrateur de votre réseau.
      </span>
    </header>
  );
}
