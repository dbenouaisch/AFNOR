import Link from 'next/link';
import { exigerSession } from '@/lib/acces/garde';
import { destinationApresConnexion, libelleRole } from '@/lib/auth/redirection';
import { deconnecter } from '../connexion/actions';
import styles from './coquille.module.css';

/** Coquille commune aux pages connectées. Aucune page de ce groupe n'est visible sans session valide. */
export default async function CoquilleApplication({ children }: { children: React.ReactNode }) {
  const acteur = await exigerSession();
  return (
    <div className={styles.coquille}>
      <header className={styles.entete}>
        <Link href={destinationApresConnexion(acteur)} className={styles.marque}>
          <span aria-hidden="true" className={styles.logo}>
            IA
          </span>
          <span>Idéal Audition · Qualité</span>
        </Link>
        <div className={styles.utilisateur}>
          <span className={styles.role}>{libelleRole(acteur)}</span>
          <span>
            {acteur.prenom} {acteur.nom}
          </span>
          <form action={deconnecter}>
            <button type="submit" className={styles.deconnexion}>
              Se déconnecter
            </button>
          </form>
        </div>
      </header>
      <main className={styles.contenu}>{children}</main>
    </div>
  );
}
