import Link from 'next/link';
import { exigerSession } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import { compterNonLues } from '@/lib/notifications/service';
import { peut } from '@/lib/droits';
import { destinationApresConnexion, libelleRole } from '@/lib/auth/redirection';
import { NavLien } from './nav-lien';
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
          <span className={styles.marqueTexte}>
            Idéal Audition
            <small>Cockpit Qualité NF 518</small>
          </span>
        </Link>
        <nav aria-label="Navigation" className={styles.navigation}>
          {peut(acteur, 'FICHE_CENTRE') ? <NavLien href="/centres">Centres</NavLien> : null}
          {peut(acteur, 'ACTION_LIRE') ? <NavLien href="/actions">Actions</NavLien> : null}
          {peut(acteur, 'CONTROLE_CONTINU_LIRE') ? (
            <NavLien href="/alertes">Alertes</NavLien>
          ) : null}
          {peut(acteur, 'AUDIT_LIRE') ? <NavLien href="/audits">Audits</NavLien> : null}
          {peut(acteur, 'IMPORTS_LIRE') ? <NavLien href="/imports">Imports</NavLien> : null}
          {peut(acteur, 'EQUIPE_LIRE') ? <NavLien href="/equipe">Équipe</NavLien> : null}
          {peut(acteur, 'GERANT_INVITER') ? <NavLien href="/gerants">Gérants</NavLien> : null}
          <NavLien href="/securite">Sécurité</NavLien>
          <NavLien href="/notifications">Notifications{nonLues > 0 ? ` (${nonLues})` : ''}</NavLien>
          {peut(acteur, 'ADMINISTRATION_ECRIRE') ? (
            <NavLien href="/administration">Administration</NavLien>
          ) : null}
        </nav>
        <div className={styles.utilisateur}>
          <span className={styles.role}>{libelleRole(acteur)}</span>
          <span className={styles.nomUtilisateur}>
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
