import Link from 'next/link';
import type { LigneRegistre } from '@/lib/verifications/service';
import { PastilleStatut } from './pastille-statut';
import styles from './controles.module.css';

/**
 * Centres en lignes, engagements en colonnes groupés par critère. Une cellule ouvre la page du couple centre × engagement ;
 * l'en-tête de ligne ouvre la vue du centre. Une dernière vérification sans preuve est signalée en texte (« sans preuve »),
 * même quand le statut est « bientôt » ou « échu ».
 */
/** « Validé sans preuve » le dit déjà ; « non applicable » n'a plus de preuve à montrer. */
const sansPreuveSignale = (l: LigneRegistre) =>
  l.derniere?.sansPreuve === true && l.statut !== 'SANS_PREUVE' && l.statut !== 'NON_APPLICABLE';

export function Matrice({
  lignes,
  statutAffiche,
}: {
  lignes: LigneRegistre[];
  /** Quand un statut est filtré, les autres cellules sont vidées (la grille garde sa forme). */
  statutAffiche?: string;
}) {
  const engagements = new Map<string, LigneRegistre['engagement']>();
  const centres = new Map<string, string>();
  const cellules = new Map<string, LigneRegistre>();
  for (const l of lignes) {
    engagements.set(l.engagement.id, l.engagement);
    centres.set(l.centre.id, l.centre.nom);
    cellules.set(`${l.centre.id}|${l.engagement.id}`, l);
  }
  const colonnes = [...engagements.values()].sort(
    (a, b) => a.critere.localeCompare(b.critere, 'fr') || a.ordre - b.ordre,
  );
  const groupes: { critere: string; n: number }[] = [];
  for (const e of colonnes) {
    const dernier = groupes[groupes.length - 1];
    if (dernier?.critere === e.critere) dernier.n += 1;
    else groupes.push({ critere: e.critere, n: 1 });
  }
  const debuts = new Set(
    groupes.map((_, i) => colonnes[groupes.slice(0, i).reduce((s, g) => s + g.n, 0)]!.id),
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
            <th scope="col" rowSpan={2}>
              Centre
            </th>
            {groupes.map((g) => (
              <th key={g.critere} scope="colgroup" colSpan={g.n} className={styles.groupe}>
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
                className={debuts.has(e.id) ? styles.groupe : undefined}
              >
                <abbr title={e.libelle}>Eng. {e.ordre}</abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...centres].map(([centreId, nom]) => (
            <tr key={centreId}>
              <th scope="row">
                <Link href={`/controles?vue=centre&centre=${centreId}`}>{nom}</Link>
              </th>
              {colonnes.map((e) => {
                const l = cellules.get(`${centreId}|${e.id}`);
                const visible = l && (!statutAffiche || l.statut === statutAffiche);
                return (
                  <td key={e.id} className={debuts.has(e.id) ? styles.groupe : undefined}>
                    {visible ? (
                      <Link
                        href={`/controles/${centreId}/${e.id}`}
                        className={styles.cellule}
                        title={`${nom} : ${e.libelle}`}
                      >
                        <PastilleStatut statut={l.statut} />
                        {sansPreuveSignale(l) ? (
                          <span className={styles.sansPreuve}>sans preuve</span>
                        ) : null}
                      </Link>
                    ) : (
                      <span className={styles.vide} aria-hidden="true">
                        ·
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
