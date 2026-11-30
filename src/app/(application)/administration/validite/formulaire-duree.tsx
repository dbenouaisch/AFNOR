'use client';

import { useActionState } from 'react';
import styles from '../../coquille.module.css';
import { regler, type EtatDuree } from './actions';

const VIDE: EtatDuree = {};

/** Durée de validité d'un engagement, modifiable en ligne (1 à 60 mois). */
export function FormulaireDuree({
  engagementId,
  libelle,
  mois,
}: {
  engagementId: string;
  libelle: string;
  mois: number;
}) {
  const [etat, action, enCours] = useActionState(regler, VIDE);
  return (
    <form action={action} className={styles.formulaire}>
      <input type="hidden" name="engagementId" value={engagementId} />
      <label className={styles.champ}>
        <span>Durée (mois)</span>
        <input
          type="number"
          name="mois"
          min={1}
          max={60}
          step={1}
          defaultValue={mois}
          required
          aria-label={`Durée de validité en mois : ${libelle}`}
        />
      </label>
      <button type="submit" className={styles.boutonSecondaire} disabled={enCours}>
        {enCours ? 'En cours…' : 'Enregistrer'}
      </button>
      {etat.erreur ? (
        <p role="alert" className={styles.erreur}>
          {etat.erreur}
        </p>
      ) : null}
      {etat.ok ? <p role="status">Enregistré.</p> : null}
    </form>
  );
}
