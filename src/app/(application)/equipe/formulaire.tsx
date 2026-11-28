'use client';

import { useActionState } from 'react';
import styles from '../coquille.module.css';
import { inviter, type EtatEquipe } from './actions';

const VIDE: EtatEquipe = {};

export function FormulaireInvitation({ centres }: { centres: { id: string; nom: string }[] }) {
  const [etat, action, enCours] = useActionState(inviter, VIDE);
  return (
    <form action={action} className={styles.formulaire}>
      <label className={styles.champ}>
        Adresse e-mail
        <input name="email" type="email" required placeholder="prenom.nom@exemple.fr" />
      </label>
      <label className={styles.champ}>
        Rôle
        <select name="role" defaultValue="RESPONSABLE">
          <option value="RESPONSABLE">Responsable de centre</option>
          <option value="COLLABORATEUR">Collaborateur</option>
          <option value="GERANT">Gérant multi-centres</option>
        </select>
      </label>
      <fieldset className={styles.champ}>
        <legend>Centres accessibles</legend>
        {centres.map((c) => (
          <label key={c.id}>
            <input type="checkbox" name="centreIds" value={c.id} /> {c.nom}
          </label>
        ))}
      </fieldset>
      <button type="submit" disabled={enCours} className={styles.bouton}>
        {enCours ? 'Envoi…' : 'Envoyer l’invitation'}
      </button>
      {etat.erreur ? (
        <p role="alert" className={styles.erreur}>
          {etat.erreur}
        </p>
      ) : null}
      {etat.ok ? (
        <p role="status" className={styles.succes}>
          {etat.ok}
        </p>
      ) : null}
    </form>
  );
}
