import Link from 'next/link';
import { exigerSession } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import { compterNonLues } from '@/lib/notifications/service';
import { peut } from '@/lib/droits';
import { destinationApresConnexion, libelleRole } from '@/lib/auth/redirection';
import { deconnecter } from '../connexion/actions';
import styles from './coquille.module.css';

/** Coquille commune aux pages connectées. Aucune page de ce groupe n'est visible sans session valide. */
export default async function CoquilleApplication({ children }: { children: React.ReactNode }) {
  const acteur = await exigerSession();
  const nonLues = await compterNonLues(getDb(), acteur.id);
  return (
    <div className={styles.coquille}>
      <header className={styles.entete}>
        <Link href={destinationApresConnexion(acteur)} className={styles.marque}>
          <span aria-hidden="true" className={styles.logo}>
            IA
          </span>
          <span>Idéal Audition · Qualité</span>
        </Link>
        <nav aria-label="Navigation" className={styles.navigation}>
          {peut(acteur, 'FICHE_CENTRE') ? <Link href="/centres">Centres</Link> : null}
          {peut(acteur, 'ACTION_LIRE') ? <Link href="/actions">Actions</Link> : null}
          {peut(acteur, 'CONTROLE_CONTINU_LIRE') ? <Link href="/alertes">Alertes</Link> : null}
          {peut(acteur, 'AUDIT_LIRE') ? <Link href="/audits">Audits</Link> : null}
          {peut(acteur, 'IMPORTS_LIRE') ? <Link href="/imports">Imports</Link> : null}
          {peut(acteur, 'EQUIPE_LIRE') ? <Link href="/equipe">Équipe</Link> : null}
          {peut(acteur, 'GERANT_INVITER') ? <Link href="/gerants">Gérants</Link> : null}
          <Link href="/securite">Sécurité</Link>
          <Link href="/notifications">Notifications{nonLues > 0 ? ` (${nonLues})` : ''}</Link>
          {peut(acteur, 'ADMINISTRATION_ECRIRE') ? (
            <Link href="/administration">Administration</Link>
          ) : null}
        </nav>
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
