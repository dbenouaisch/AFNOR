'use client';

import { useActionState } from 'react';
import styles from '../../coquille.module.css';
import { enregistrerEtape, type EtatEtape } from './actions';

export function FormulaireEtape({
  centreId,
  etape,
  libelle,
  statut,
  date,
}: {
  centreId: string;
  etape: string;
  libelle: string;
  statut: string;
  date: string;
}) {
  const [etat, action, enCours] = useActionState(
    enregistrerEtape.bind(null, centreId),
    {} as EtatEtape,
  );
  return (
    <form action={action} style={{ display: 'grid', gap: 6 }}>
      <input type="hidden" name="etape" value={etape} />
      <label className={styles.champ}>
        <span className="sr-only" style={{ position: 'absolute', left: -9999 }}>
          Statut : {libelle}
        </span>
        <select name="statut" defaultValue={statut} aria-label={`Statut : ${libelle}`}>
          <option value="A_VENIR">À venir</option>
          <option value="EN_COURS">En cours</option>
          <option value="FAIT">Fait</option>
        </select>
      </label>
      <input type="date" name="date" defaultValue={date} aria-label={`Date : ${libelle}`} />
      <button type="submit" disabled={enCours} className={styles.boutonSecondaire}>
        Enregistrer
      </button>
      {etat.erreur ? (
        <small role="alert" className={styles.erreur}>
          {etat.erreur}
        </small>
      ) : null}
    </form>
  );
}
