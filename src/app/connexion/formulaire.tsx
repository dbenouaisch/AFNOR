'use client';

import { useActionState } from 'react';
import { connecter, type EtatConnexion } from './actions';
import styles from './connexion.module.css';

const ETAT_INITIAL: EtatConnexion = {};

export function FormulaireConnexion() {
  const [etat, action, enCours] = useActionState(connecter, ETAT_INITIAL);
  return (
    <form action={action} className={styles.form}>
      <h2>Connexion</h2>
      {etat.erreur ? (
        <p role="alert" className={styles.erreur}>
          {etat.erreur}
        </p>
      ) : null}
      <div className={styles.champ}>
        <label htmlFor="email">Adresse e-mail</label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          placeholder="prenom.nom@exemple.fr"
          required
        />
      </div>
      <div className={styles.champ}>
        <label htmlFor="motDePasse">Mot de passe</label>
        <input
          id="motDePasse"
          name="motDePasse"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>
      <button type="submit" disabled={enCours} className={styles.bouton}>
        {enCours ? 'Connexion…' : 'Se connecter'}
      </button>
      <p className={styles.oublie}>
        Mot de passe oublié ? Contactez l&apos;administrateur de votre réseau.
      </p>
      <div className={styles.apres}>
        <strong>Après la connexion</strong>
        <span>
          <b>Franchisé de plusieurs centres</b> : vous choisissez le centre à ouvrir.
        </span>
        <span>
          <b>Responsable d&apos;un centre</b> : vous arrivez directement sur votre centre.
        </span>
        <span>
          <b>Siège qualité et contrôleur</b> : vous arrivez sur le cockpit réseau.
        </span>
      </div>
    </form>
  );
}
