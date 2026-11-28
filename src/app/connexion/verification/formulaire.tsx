'use client';

import { useActionState } from 'react';
import { type EtatConnexion, verifierCode } from '../actions';
import styles from '../connexion.module.css';

export function FormulaireVerification() {
  const [etat, action, enCours] = useActionState(verifierCode, {} as EtatConnexion);
  return (
    <form action={action} className={styles.form}>
      <h2>Vérification en deux étapes</h2>
      <p>
        Saisissez le code à 6 chiffres de votre application d’authentification, ou un code de
        secours.
      </p>
      {etat.erreur ? (
        <p role="alert" className={styles.erreur}>
          {etat.erreur}
        </p>
      ) : null}
      <div className={styles.champ}>
        <label htmlFor="code">Code</label>
        <input
          id="code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          required
        />
      </div>
      <button type="submit" disabled={enCours} className={styles.bouton}>
        {enCours ? 'Vérification…' : 'Valider'}
      </button>
    </form>
  );
}
