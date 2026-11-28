import type { ReactNode } from 'react';
import styles from './tableau.module.css';

export type Colonne<T> = {
  cle: string;
  titre: string;
  /** Rendu de la cellule ; par défaut, la valeur de `ligne[cle]`. */
  rendu?: (ligne: T) => ReactNode;
};

/** Tableau à défilement horizontal (jamais de débordement de page sur petit écran). */
export function Tableau<T extends Record<string, unknown>>({
  legende,
  colonnes,
  lignes,
  largeurMin = 640,
  vide = 'Aucune donnée.',
}: {
  legende: string;
  colonnes: Colonne<T>[];
  lignes: T[];
  largeurMin?: number;
  vide?: string;
}) {
  return (
    <div className={styles.defilement}>
      <table className={styles.tableau} style={{ minWidth: largeurMin }}>
        <caption className={styles.legende}>{legende}</caption>
        <thead>
          <tr>
            {colonnes.map((c) => (
              <th key={c.cle} scope="col">
                {c.titre}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lignes.length === 0 ? (
            <tr>
              <td colSpan={colonnes.length} className={styles.vide}>
                {vide}
              </td>
            </tr>
          ) : (
            lignes.map((ligne, i) => (
              <tr key={i}>
                {colonnes.map((c) => (
                  <td key={c.cle}>{c.rendu ? c.rendu(ligne) : (ligne[c.cle] as ReactNode)}</td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
