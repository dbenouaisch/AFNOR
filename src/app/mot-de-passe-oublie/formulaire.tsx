'use client';

import { useActionState } from 'react';
import styles from '../connexion/connexion.module.css';
import { demander, type EtatOubli } from './actions';

export function FormulaireOubli() {
  const [etat, action, enCours] = useActionState(demander, {} as EtatOubli);
  if (etat.envoye) {
    return (
      <div className={styles.form} role="status">
        <h2>Vérifiez votre messagerie</h2>
        <p>
          Si cette adresse correspond à un compte, un e-mail vient de partir avec un lien valable
          une heure. Pensez à regarder dans les courriers indésirables.
        </p>
        <a href="/connexion">Retour à la connexion</a>
      </div>
    );
  }
  return (
    <form action={action} className={styles.form}>
      <h2>Mot de passe oublié</h2>
      <p>
        Saisissez l&apos;adresse e-mail de votre compte : nous vous envoyons un lien pour en choisir
        un nouveau.
      </p>
      {etat.erreur ? (
        <p role="alert" className={styles.erreur}>
          {etat.erreur}
        </p>
      ) : null}
      <div className={styles.champ}>
        <label htmlFor="email">Adresse e-mail</label>
        <input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <button type="submit" disabled={enCours} className={styles.bouton}>
        {enCours ? 'Envoi…' : 'Recevoir le lien'}
      </button>
      <a href="/connexion">Retour à la connexion</a>
    </form>
  );
}
