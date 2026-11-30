'use client';

import { useActionState } from 'react';
import styles from '../coquille.module.css';
import { basculerApplicabilite, type EtatApplicabilite } from './actions';

const VIDE: EtatApplicabilite = {};

/** « Rendre applicable » (un clic) ou « Non applicable » (motif obligatoire, dans un <details>). */
export function Applicabilite({
  centreId,
  engagementId,
  libelle,
  nonApplicable,
}: {
  centreId: string;
  engagementId: string;
  libelle: string;
  nonApplicable: boolean;
}) {
  const [etat, action, enCours] = useActionState(basculerApplicabilite, VIDE);
  const ids = (
    <>
      <input type="hidden" name="centreId" value={centreId} />
      <input type="hidden" name="engagementId" value={engagementId} />
    </>
  );
  const erreur = etat.erreur ? (
    <p role="alert" className={styles.erreur}>
      {etat.erreur}
    </p>
  ) : null;
  if (nonApplicable) {
    return (
      <form action={action}>
        {ids}
        <input type="hidden" name="applicable" value="1" />
        <button
          type="submit"
          className={styles.boutonSecondaire}
          disabled={enCours}
          aria-label={`Rendre applicable : ${libelle}`}
        >
          Rendre applicable
        </button>
        {erreur}
      </form>
    );
  }
  return (
    <details>
      <summary>Non applicable</summary>
      <form action={action}>
        {ids}
        <input type="hidden" name="applicable" value="0" />
        <label className={styles.champ}>
          <span>Motif</span>
          <input
            type="text"
            name="motif"
            required
            aria-label={`Motif de non-applicabilité : ${libelle}`}
          />
        </label>
        <button type="submit" className={styles.boutonSecondaire} disabled={enCours}>
          Confirmer
        </button>
        {erreur}
      </form>
    </details>
  );
}
