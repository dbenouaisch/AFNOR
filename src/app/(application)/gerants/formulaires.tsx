'use client';

import { useActionState } from 'react';
import styles from '../coquille.module.css';
import {
  annulerGerant,
  inviterListeGerants,
  inviterUnGerant,
  renvoyerGerant,
  type EtatGerants,
} from './actions';

const VIDE: EtatGerants = {};

function Retour({ etat }: { etat: EtatGerants }) {
  return (
    <>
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
      {etat.resultats && etat.resultats.length > 0 ? (
        <ul>
          {etat.resultats.map((r) => (
            <li key={r.ligne}>
              Ligne {r.ligne} ({r.centre || 'centre vide'}) : {r.message}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

export function FormulaireUnGerant({ centres }: { centres: string[] }) {
  const [etat, action, enCours] = useActionState(inviterUnGerant, VIDE);
  return (
    <form action={action} className={styles.formulaire}>
      <label className={styles.champ}>
        Centre
        <select name="centre" required defaultValue="">
          <option value="" disabled>
            Choisir…
          </option>
          {centres.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.champ}>
        E-mail du gérant
        <input name="email" type="email" required placeholder="prenom.nom@exemple.fr" />
      </label>
      <button type="submit" disabled={enCours} className={styles.bouton}>
        {enCours ? 'Envoi…' : 'Inviter le gérant'}
      </button>
      <Retour etat={etat} />
    </form>
  );
}

export function FormulaireListeGerants() {
  const [etat, action, enCours] = useActionState(inviterListeGerants, VIDE);
  return (
    <form action={action} className={styles.formulaire}>
      <label className={styles.champ}>
        Liste « centre;e-mail » (une ligne par gérant)
        <textarea
          name="liste"
          rows={6}
          placeholder={'Roanne;prenom.nom@exemple.fr\nFirminy;autre.personne@exemple.fr'}
        />
      </label>
      <label className={styles.champ}>
        ou un fichier .csv
        <input type="file" name="fichier" accept=".csv,.txt" />
      </label>
      <button type="submit" disabled={enCours} className={styles.bouton}>
        {enCours ? 'Envoi…' : 'Envoyer les invitations'}
      </button>
      <Retour etat={etat} />
    </form>
  );
}

export function BoutonsInvitation({ id }: { id: string }) {
  const [etatR, actionR, enCoursR] = useActionState(() => renvoyerGerant(id), VIDE);
  const [etatA, actionA, enCoursA] = useActionState(() => annulerGerant(id), VIDE);
  return (
    <>
      <form action={actionR} style={{ display: 'inline' }}>
        <button type="submit" disabled={enCoursR} className={styles.boutonSecondaire}>
          Renvoyer
        </button>
      </form>{' '}
      <form action={actionA} style={{ display: 'inline' }}>
        <button type="submit" disabled={enCoursA} className={styles.boutonSecondaire}>
          Annuler
        </button>
      </form>
      <Retour etat={etatR.erreur ? etatR : etatA} />
    </>
  );
}
