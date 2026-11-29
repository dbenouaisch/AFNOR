'use client';

import { useActionState } from 'react';
import styles from '../coquille.module.css';
import { agirParEmail, envoyerLien, exigerChangement, type EtatCompte } from './actions';

const VIDE: EtatCompte = {};

function Retour({ etat }: { etat: EtatCompte }) {
  return (
    <>
      {etat.erreur ? (
        <small role="alert" className={styles.erreur}>
          {etat.erreur}
        </small>
      ) : null}
      {etat.ok ? (
        <small role="status" className={styles.succes}>
          {etat.ok}
        </small>
      ) : null}
    </>
  );
}

/** Deux boutons pour une personne de l'équipe : lien de réinitialisation, ou changement exigé. */
export function BoutonsMotDePasse({ cibleId, nom }: { cibleId: string; nom: string }) {
  const [etatL, actionL, enCoursL] = useActionState(() => envoyerLien(cibleId), VIDE);
  const [etatE, actionE, enCoursE] = useActionState(() => exigerChangement(cibleId), VIDE);
  return (
    <>
      <form action={actionL}>
        <button
          type="submit"
          disabled={enCoursL}
          className={styles.boutonSecondaire}
          aria-label={`Envoyer un lien de nouveau mot de passe à ${nom}`}
        >
          Envoyer un lien
        </button>
      </form>
      <form action={actionE}>
        <button
          type="submit"
          disabled={enCoursE}
          className={styles.boutonSecondaire}
          aria-label={`Exiger un nouveau mot de passe de ${nom}`}
        >
          Exiger un changement
        </button>
      </form>
      <Retour etat={etatL.erreur || etatL.ok ? etatL : etatE} />
    </>
  );
}

export function FormulaireCompteParEmail() {
  const [etat, action, enCours] = useActionState(agirParEmail, VIDE);
  return (
    <form action={action} className={styles.formulaire}>
      <label className={styles.champ}>
        Adresse e-mail du compte
        <input name="email" type="email" required placeholder="prenom.nom@exemple.fr" />
      </label>
      <button type="submit" name="mode" value="lien" disabled={enCours} className={styles.bouton}>
        Envoyer un lien de nouveau mot de passe
      </button>
      <button
        type="submit"
        name="mode"
        value="exiger"
        disabled={enCours}
        className={styles.boutonSecondaire}
      >
        Exiger un changement à la prochaine connexion
      </button>
      <Retour etat={etat} />
    </form>
  );
}
