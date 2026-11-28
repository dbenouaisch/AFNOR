import Link from 'next/link';
import { exigerSession } from '@/lib/acces/garde';
import { peut } from '@/lib/droits';
import { REFERENTIEL_NF518_R6 } from '@/lib/referentiel/nf518-r6';
import styles from '../coquille.module.css';

export const metadata = { title: 'Bienvenue · Idéal Audition Qualité' };

export default async function PageBienvenue() {
  const acteur = await exigerSession();
  const criteres = REFERENTIEL_NF518_R6.criteres;
  const engagements = criteres.reduce((n, c) => n + c.engagements.length, 0);
  return (
    <>
      <header className={styles.entetePage}>
        <h1>Bienvenue, {acteur.prenom}. Ravi de vous accueillir.</h1>
        <span className={styles.sousTitre}>
          Cet espace vous aide à préparer la certification NF Service Audioprothésiste, pas à pas.
          Il est là pour vous simplifier la vie, pas pour vous surveiller.
        </span>
      </header>
      <div className={styles.cartes}>
        <div className={styles.carte}>
          <small>2 minutes</small>
          <strong>
            Découvrez les {criteres.length} critères et {engagements} engagements
          </strong>
          <p>Un tour rapide de ce que la norme attend de votre centre, en mots simples.</p>
          {peut(acteur, 'FICHE_CENTRE') ? <Link href="/centres">Faire le tour</Link> : null}
        </div>
        <div className={styles.carte}>
          <small>3 minutes</small>
          <strong>Faites votre première tâche</strong>
          <p>
            Chaque tâche est courte, avec son échéance et la raison pour laquelle on vous la
            demande. Vous pouvez la quitter et la reprendre : ce que vous saisissez est enregistré
            automatiquement.
          </p>
          {peut(acteur, 'ACTION_LIRE') ? <Link href="/actions">Voir mes tâches</Link> : null}
        </div>
        {peut(acteur, 'EQUIPE_ECRIRE') ? (
          <div className={styles.carte}>
            <small>2 minutes</small>
            <strong>Invitez votre équipe</strong>
            <p>Chacun voit uniquement ce qui le concerne. Vous gardez la main sur les accès.</p>
            <Link href="/equipe">Inviter</Link>
          </div>
        ) : null}
      </div>
      <h2>Ce que vous pouvez attendre de nous</h2>
      <ul>
        <li>Des tâches courtes, avec le temps estimé.</li>
        <li>Des informations déjà remplies quand on les connaît.</li>
        <li>Un référent qualité qui répond sous 24 heures.</li>
      </ul>
      <h2>Ce que nous ne faisons jamais</h2>
      <ul>
        <li>Afficher le nom d’un patient.</li>
        <li>Montrer vos fichiers à un autre centre.</li>
        <li>
          Vous classer ni vous comparer aux autres centres : vous ne voyez que votre progression.
        </li>
      </ul>
    </>
  );
}
