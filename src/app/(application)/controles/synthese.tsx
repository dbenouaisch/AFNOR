import Link from 'next/link';
import { LIBELLE_STATUT_CONTROLE, type StatutControle } from '@/lib/verifications/regles';
import type { LigneRegistre } from '@/lib/verifications/service';
import { BarreStatuts, CARRE } from './matrice';
import styles from './controles.module.css';

/** Ordre des compteurs : ce qui demande une action d'abord. « Non applicable » n'est pas compté. */
const ORDRE: StatutControle[] = ['ECHU', 'BIENTOT', 'SANS_PREUVE', 'JAMAIS', 'A_JOUR'];

/**
 * Bandeau de synthèse : part des contrôles à jour et un compteur par statut. Chaque compteur est un lien qui filtre
 * la page sur ce statut (un second clic retire le filtre).
 */
export function Synthese({
  lignes,
  statutActif,
  parametres,
}: {
  lignes: LigneRegistre[];
  statutActif?: StatutControle;
  /** Paramètres de l'URL courante, sans `statut`. */
  parametres: Record<string, string>;
}) {
  const applicables = lignes.filter((l) => l.statut !== 'NON_APPLICABLE');
  const n = (s: StatutControle) => lignes.filter((l) => l.statut === s).length;
  const pct = applicables.length ? Math.round((100 * n('A_JOUR')) / applicables.length) : 0;
  const lien = (s: StatutControle) => {
    const p = new URLSearchParams(parametres);
    if (s !== statutActif) p.set('statut', s);
    const q = p.toString();
    return q ? `/controles?${q}` : '/controles';
  };
  return (
    <section className={styles.synthese} aria-label="Synthèse">
      <div className={styles.couverture}>
        <span className={styles.etiquette}>Contrôles à jour</span>
        <strong className={styles.grandChiffre}>{pct} %</strong>
        <span className={styles.etiquette}>
          {n('A_JOUR')} sur {applicables.length} contrôles applicables
        </span>
        <BarreStatuts lignes={lignes} />
      </div>
      <ul className={styles.compteurs} aria-label="Nombre de contrôles par statut">
        {ORDRE.map((s) => (
          <li key={s}>
            <Link
              href={lien(s)}
              className={s === statutActif ? styles.compteurActif : undefined}
              aria-current={s === statutActif ? 'true' : undefined}
            >
              <strong data-statut={s}>{n(s)}</strong>
              <span>
                <span className={`${styles.carre} ${styles[CARRE[s]]}`} aria-hidden="true" />
                {LIBELLE_STATUT_CONTROLE[s]}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
