'use client';

import { useActionState } from 'react';
import styles from '../../connexion/connexion.module.css';
import { accepter, type EtatAcceptation } from './actions';

const ETAT_INITIAL: EtatAcceptation = {};

export function FormulaireAcceptation({
  jeton,
  email,
  compteExistant,
}: {
  jeton: string;
  email: string;
  compteExistant: boolean;
}) {
  const [etat, action, enCours] = useActionState(accepter.bind(null, jeton), ETAT_INITIAL);
  return (
    <form action={action} className={styles.form}>
      <h2>{compteExistant ? 'Accepter l’invitation' : 'Créer votre accès'}</h2>
      <p>
        Invitation pour <strong>{email}</strong>.
      </p>
      {etat.erreur ? (
        <p role="alert" className={styles.erreur}>
          {etat.erreur}
        </p>
      ) : null}
      {compteExistant ? (
        <p>
          Vous avez déjà un compte : vos nouveaux centres seront ajoutés. Vous vous connecterez
          ensuite avec votre mot de passe habituel.
        </p>
      ) : (
        <>
          <div className={styles.champ}>
            <label htmlFor="prenom">Prénom</label>
            <input id="prenom" name="prenom" autoComplete="given-name" required />
          </div>
          <div className={styles.champ}>
            <label htmlFor="nom">Nom</label>
            <input id="nom" name="nom" autoComplete="family-name" required />
          </div>
          <div className={styles.champ}>
            <label htmlFor="motDePasse">Mot de passe (12 caractères minimum)</label>
            <input
              id="motDePasse"
              name="motDePasse"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              required
            />
          </div>
          <div className={styles.champ}>
            <label htmlFor="confirmation">Confirmer le mot de passe</label>
            <input
              id="confirmation"
              name="confirmation"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              required
            />
          </div>
        </>
      )}
      <button type="submit" disabled={enCours} className={styles.bouton}>
        {enCours ? 'Validation…' : compteExistant ? 'Accepter' : 'Créer mon accès'}
      </button>
    </form>
  );
}
