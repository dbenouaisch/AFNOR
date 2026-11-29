'use client';

import { useActionState } from 'react';
import styles from '../coquille.module.css';
import { changerControleur, type EtatAudit } from './actions';

/** Choix du contrôleur d'un audit planifié. Aucune notification n'est envoyée (décision du client). */
export function ChangerControleur({
  auditId,
  controleurId,
  controleurs,
}: {
  auditId: string;
  controleurId: string;
  controleurs: { id: string; nom: string }[];
}) {
  const [etat, action, enCours] = useActionState(changerControleur, {} as EtatAudit);
  return (
    <form key={controleurId} action={action} className={styles.ligneAction}>
      <input type="hidden" name="auditId" value={auditId} />
      <select name="controleurId" defaultValue={controleurId} aria-label="Contrôleur de l’audit">
        {controleurs.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nom}
          </option>
        ))}
      </select>
      <button type="submit" disabled={enCours} className={styles.boutonSecondaire}>
        Enregistrer
      </button>
      {etat.erreur ? (
        <span role="alert" className={styles.erreur}>
          {etat.erreur}
        </span>
      ) : null}
      {etat.ok ? (
        <span role="status" className={styles.succes}>
          Contrôleur modifié
        </span>
      ) : null}
    </form>
  );
}
