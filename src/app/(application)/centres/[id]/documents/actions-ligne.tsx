'use client';

import { useActionState } from 'react';
import styles from '../../../coquille.module.css';
import { actionEnvoyer, actionRefuser, actionValider, type EtatDocument } from './actions';

const VIDE: EtatDocument = {};

function Champs({ centreId, documentId }: { centreId: string; documentId: string }) {
  return (
    <>
      <input type="hidden" name="centreId" value={centreId} />
      <input type="hidden" name="documentId" value={documentId} />
    </>
  );
}

export function BoutonEnvoyer({ centreId, documentId }: { centreId: string; documentId: string }) {
  const [etat, action, enCours] = useActionState(actionEnvoyer, VIDE);
  return (
    <form action={action} className={styles.ligneAction}>
      <Champs centreId={centreId} documentId={documentId} />
      <button type="submit" disabled={enCours} className={styles.bouton}>
        Envoyer au siège
      </button>
      {etat.erreur ? (
        <span role="alert" className={styles.erreur}>
          {etat.erreur}
        </span>
      ) : null}
    </form>
  );
}

export function BoutonsValidation({
  centreId,
  documentId,
}: {
  centreId: string;
  documentId: string;
}) {
  const [etatV, valider, enCoursV] = useActionState(actionValider, VIDE);
  const [etatR, refuser, enCoursR] = useActionState(actionRefuser, VIDE);
  return (
    <div className={styles.ligneAction}>
      <form action={valider}>
        <Champs centreId={centreId} documentId={documentId} />
        <button type="submit" disabled={enCoursV} className={styles.bouton}>
          Valider
        </button>
      </form>
      <form action={refuser} className={styles.ligneAction}>
        <Champs centreId={centreId} documentId={documentId} />
        <input name="motif" placeholder="Motif du refus" aria-label="Motif du refus" required />
        <button type="submit" disabled={enCoursR} className={styles.boutonSecondaire}>
          Refuser
        </button>
      </form>
      {etatV.erreur || etatR.erreur ? (
        <span role="alert" className={styles.erreur}>
          {etatV.erreur ?? etatR.erreur}
        </span>
      ) : null}
    </div>
  );
}
