'use client';

import { useActionState } from 'react';
import styles from '../../connexion/connexion.module.css';
import { choisir, type EtatReinitialisation } from './actions';

export function FormulaireReinitialisation({ jeton, email }: { jeton: string; email: string }) {
  const [etat, action, enCours] = useActionState(
    choisir.bind(null, jeton),
    {} as EtatReinitialisation,
  );
  return (
    <form action={action} className={styles.form}>
      <h2>Nouveau mot de passe</h2>
      <p>
        Compte : <strong>{email}</strong>
      </p>
      {etat.erreur ? (
        <p role="alert" className={styles.erreur}>
          {etat.erreur}
        </p>
      ) : null}
      <div className={styles.champ}>
        <label htmlFor="nouveau">Nouveau mot de passe (12 caractères minimum)</label>
        <input
          id="nouveau"
          name="nouveau"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
        />
      </div>
      <div className={styles.champ}>
        <label htmlFor="confirmation">Confirmer</label>
        <input
          id="confirmation"
          name="confirmation"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
        />
      </div>
      <button type="submit" disabled={enCours} className={styles.bouton}>
        {enCours ? 'Enregistrement…' : 'Enregistrer'}
      </button>
    </form>
  );
}
