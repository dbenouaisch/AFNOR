import Link from 'next/link';
import { LIBELLE_STATUT_CONTROLE, type StatutControle } from '@/lib/verifications/regles';
import type { LigneRegistre } from '@/lib/verifications/service';
import styles from './controles.module.css';

/** Ordre d'urgence : les centres qui ont le plus à traiter passent en tête. */
const POIDS: Partial<Record<StatutControle, number>> = {
  ECHU: 100,
  SANS_PREUVE: 6,
  BIENTOT: 4,
  JAMAIS: 2,
};

/** Classe CSS du carré de chaque statut (la couleur n'est jamais seule : symbole et texte caché). */
export const CARRE: Record<StatutControle, string> = {
  A_JOUR: 'carreAJour',
  BIENTOT: 'carreBientot',
  SANS_PREUVE: 'carreSansPreuve',
  ECHU: 'carreEchu',
  JAMAIS: 'carreJamais',
  NON_APPLICABLE: 'carreNonApplicable',
};

/** « Validé sans preuve » le dit déjà ; « non applicable » n'a plus de preuve à montrer. */
const sansPreuveSignale = (l: LigneRegistre) =>
  l.derniere?.sansPreuve === true && l.statut !== 'SANS_PREUVE' && l.statut !== 'NON_APPLICABLE';

const date = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'UTC' });

function infobulle(l: LigneRegistre): string {
  const morceaux = [`${l.centre.nom} · ${l.engagement.libelle}`, LIBELLE_STATUT_CONTROLE[l.statut]];
  if (l.derniere) {
    morceaux.push(`vérifié le ${date(l.derniere.verifieLe)} par ${l.derniere.verifiePar}`);
    morceaux.push(`échéance ${date(l.derniere.echeance)}`);
    if (sansPreuveSignale(l)) morceaux.push('sans preuve');
  }
  return morceaux.join(' · ');
}

/** Barre empilée : part de chaque statut parmi les engagements applicables. */
export function BarreStatuts({
  lignes,
  className,
}: {
  lignes: LigneRegistre[];
  className?: string;
}) {
  const applicables = lignes.filter((l) => l.statut !== 'NON_APPLICABLE');
  const part = (s: StatutControle) =>
    applicables.length
      ? (100 * applicables.filter((l) => l.statut === s).length) / applicables.length
      : 0;
  return (
    <span className={`${styles.barre} ${className ?? ''}`} aria-hidden="true">
      {(['A_JOUR', 'BIENTOT', 'SANS_PREUVE', 'ECHU'] as const).map((s) => (
        <span key={s} className={styles[CARRE[s]]} style={{ width: `${part(s)}%` }} />
      ))}
    </span>
  );
}

/**
 * Centres en lignes (les plus urgents d'abord), engagements en colonnes groupés par critère.
 * Chaque cellule est un carré coloré qui ouvre la page du couple ; l'en-tête de ligne ouvre la vue du centre.
 */
export function Matrice({
  lignes,
  statutAffiche,
}: {
  lignes: LigneRegistre[];
  /** Quand un statut est filtré, les autres cellules sont vidées (la grille garde sa forme). */
  statutAffiche?: StatutControle;
}) {
  const engagements = new Map<string, LigneRegistre['engagement']>();
  const parCentre = new Map<string, LigneRegistre[]>();
  const cellules = new Map<string, LigneRegistre>();
  for (const l of lignes) {
    engagements.set(l.engagement.id, l.engagement);
    parCentre.set(l.centre.id, [...(parCentre.get(l.centre.id) ?? []), l]);
    cellules.set(`${l.centre.id}|${l.engagement.id}`, l);
  }
  const colonnes = [...engagements.values()].sort(
    (a, b) => a.critere.localeCompare(b.critere, 'fr') || a.ordre - b.ordre,
  );
  const groupes: { critere: string; n: number; debut: string }[] = [];
  for (const e of colonnes) {
    const dernier = groupes[groupes.length - 1];
    if (dernier?.critere === e.critere) dernier.n += 1;
    else groupes.push({ critere: e.critere, n: 1, debut: e.id });
  }
  const debuts = new Set(groupes.map((g) => g.debut));
  const urgence = (ls: LigneRegistre[]) => ls.reduce((s, l) => s + (POIDS[l.statut] ?? 0), 0);
  const centres = [...parCentre.values()].sort(
    (a, b) => urgence(b) - urgence(a) || a[0]!.centre.nom.localeCompare(b[0]!.centre.nom, 'fr'),
  );
  return (
    <div
      className={styles.defilement}
      tabIndex={0}
      role="region"
      aria-label="Matrice des contrôles"
    >
      <table className={styles.matrice}>
        <caption className="sr-only">Statut de chaque engagement par centre</caption>
        <thead>
          <tr>
            <th scope="col" rowSpan={2} className={styles.colCentre}>
              Centre
            </th>
            {groupes.map((g) => (
              <th key={g.debut} scope="colgroup" colSpan={g.n} className={styles.theme}>
                {g.critere}
              </th>
            ))}
          </tr>
          <tr>
            {colonnes.map((e) => (
              <th
                key={e.id}
                scope="col"
                title={e.libelle}
                className={`${styles.nomEngagement} ${debuts.has(e.id) ? styles.groupe : ''}`}
              >
                <span>{e.libelle}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {centres.map((ls) => {
            const centre = ls[0]!.centre;
            const applicables = ls.filter((l) => l.statut !== 'NON_APPLICABLE');
            const aJour = applicables.filter((l) => l.statut === 'A_JOUR').length;
            const echus = ls.filter((l) => l.statut === 'ECHU').length;
            const aTraiter = ls.filter((l) =>
              ['ECHU', 'BIENTOT', 'SANS_PREUVE'].includes(l.statut),
            ).length;
            return (
              <tr key={centre.id}>
                <th scope="row" className={styles.colCentre}>
                  <Link href={`/controles?vue=centre&centre=${centre.id}`}>{centre.nom}</Link>
                  <span className={styles.progression}>
                    <BarreStatuts lignes={ls} className={styles.miniBarre} />
                    <span>
                      {applicables.length ? Math.round((100 * aJour) / applicables.length) : 0} %
                    </span>
                    {aTraiter ? (
                      <span className={echus ? styles.urgent : undefined}>
                        · {aTraiter} à traiter
                      </span>
                    ) : null}
                  </span>
                </th>
                {colonnes.map((e) => {
                  const l = cellules.get(`${centre.id}|${e.id}`);
                  const visible = l && (!statutAffiche || l.statut === statutAffiche);
                  return (
                    <td
                      key={e.id}
                      className={`${styles.cellule} ${debuts.has(e.id) ? styles.groupe : ''}`}
                    >
                      {visible ? (
                        <Link href={`/controles/${centre.id}/${e.id}`} title={infobulle(l)}>
                          <span
                            className={`${styles.carre} ${styles[CARRE[l.statut]]}`}
                            aria-hidden="true"
                          >
                            {sansPreuveSignale(l) ? (
                              <span className={styles.marqueSansPreuve} />
                            ) : null}
                          </span>
                          <span className="sr-only">
                            {e.libelle} : {LIBELLE_STATUT_CONTROLE[l.statut]}
                            {sansPreuveSignale(l) ? ', sans preuve' : ''}
                          </span>
                        </Link>
                      ) : null}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Légende des carrés, affichée sous la matrice. */
export function LegendeCarres() {
  return (
    <ul className={styles.legende} aria-label="Légende">
      {(Object.keys(CARRE) as StatutControle[]).map((s) => (
        <li key={s}>
          <span className={`${styles.carre} ${styles[CARRE[s]]}`} aria-hidden="true" />
          {LIBELLE_STATUT_CONTROLE[s]}
        </li>
      ))}
      <li>
        <span className={`${styles.carre} ${styles.carreBientot}`} aria-hidden="true">
          <span className={styles.marqueSansPreuve} />
        </span>
        Pastille orange dans le coin : dernière vérification sans preuve
      </li>
    </ul>
  );
}
