'use client';

import { useActionState } from 'react';
import styles from '../coquille.module.css';
import { planifier, type EtatAudit } from './actions';

export function FormulairePlanification({
  centres,
  controleurs,
}: {
  centres: { id: string; nom: string }[];
  controleurs: { id: string; nom: string }[];
}) {
  const [etat, action, enCours] = useActionState(planifier, {} as EtatAudit);
  return (
    <form action={action} className={styles.formulaire}>
      <label className={styles.champ}>
        Centre
        <select name="centreId" required>
          {centres.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nom}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.champ}>
        Type
        <select name="type" defaultValue="PROGRAMME">
          <option value="PROGRAMME">Programmé</option>
          <option value="CIBLE">Ciblé (après escalade, sous 30 jours)</option>
        </select>
      </label>
      <label className={styles.champ}>
        Date
        <input type="date" name="dateAudit" required />
      </label>
      <label className={styles.champ}>
        Contrôleur
        <select name="controleurId" required>
          {controleurs.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nom}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={enCours} className={styles.bouton}>
        Planifier l’audit
      </button>
      {etat.erreur ? (
        <p role="alert" className={styles.erreur}>
          {etat.erreur}
        </p>
      ) : null}
      {etat.ok ? (
        <p role="status" className={styles.succes}>
          Audit planifié, le centre et le contrôleur sont prévenus.
        </p>
      ) : null}
    </form>
  );
}
