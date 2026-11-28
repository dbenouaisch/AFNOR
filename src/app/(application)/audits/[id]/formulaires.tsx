'use client';

import { useActionState } from 'react';
import styles from '../../coquille.module.css';
import { enregistrerNote, enregistrerPoint, rattacher, type EtatAudit } from '../actions';

function Retour({ etat }: { etat: EtatAudit }) {
  return (
    <>
      {etat.erreur ? (
        <p role="alert" className={styles.erreur}>
          {etat.erreur}
        </p>
      ) : null}
      {etat.ok ? (
        <p role="status" className={styles.succes}>
          Enregistré.
        </p>
      ) : null}
    </>
  );
}

export function FormulairePoint({
  auditId,
  pointId,
  libelle,
  statut,
  tacheLibelle,
  tacheEcheance,
  modifiable,
}: {
  auditId: string;
  pointId: string;
  libelle: string;
  statut: string;
  tacheLibelle: string;
  tacheEcheance: string;
  modifiable: boolean;
}) {
  const [etat, action, enCours] = useActionState(
    enregistrerPoint.bind(null, auditId, pointId),
    {} as EtatAudit,
  );
  const choix = [
    ['CONFORME', 'Conforme'],
    ['A_SURVEILLER', 'À surveiller'],
    ['ECART', 'Écart'],
  ] as const;
  return (
    <form action={action} className={styles.formulaire}>
      <fieldset disabled={!modifiable}>
        <legend>{libelle}</legend>
        {choix.map(([valeur, texte]) => (
          <label key={valeur} className={styles.champ}>
            <input
              type="radio"
              name="statut"
              value={valeur}
              defaultChecked={statut === valeur}
              required
            />{' '}
            {texte}
          </label>
        ))}
        <label className={styles.champ}>
          Tâche pour le centre (facultatif)
          <input type="text" name="tacheLibelle" defaultValue={tacheLibelle} maxLength={300} />
        </label>
        <label className={styles.champ}>
          Échéance de la tâche
          <input type="date" name="tacheEcheance" defaultValue={tacheEcheance} />
        </label>
        {modifiable ? (
          <button type="submit" disabled={enCours} className={styles.boutonSecondaire}>
            Enregistrer ce point
          </button>
        ) : null}
        <Retour etat={etat} />
      </fieldset>
    </form>
  );
}

export function FormulaireNote({
  auditId,
  engagementId,
  libelle,
}: {
  auditId: string;
  engagementId: string;
  libelle: string;
}) {
  const [etat, action, enCours] = useActionState(
    enregistrerNote.bind(null, auditId, engagementId),
    {} as EtatAudit,
  );
  return (
    <form action={action} className={styles.formulaire}>
      <label className={styles.champ}>
        Note : {libelle}
        <textarea name="texte" rows={3} maxLength={2000} required />
      </label>
      <label className={styles.champ}>
        Visibilité
        <select name="visibilite" defaultValue="PARTAGEE">
          <option value="PARTAGEE">Partagée avec le centre</option>
          <option value="PRIVEE_QUALITE">Privée qualité</option>
        </select>
      </label>
      <small>Ne jamais écrire de nom de patient.</small>
      <button type="submit" disabled={enCours} className={styles.boutonSecondaire}>
        Ajouter la note
      </button>
      <Retour etat={etat} />
    </form>
  );
}

export function FormulaireRapport({
  auditId,
  documents,
}: {
  auditId: string;
  documents: { id: string; titre: string }[];
}) {
  const [etat, action, enCours] = useActionState(rattacher.bind(null, auditId), {} as EtatAudit);
  return (
    <form action={action} className={styles.formulaire}>
      <label className={styles.champ}>
        Document du centre à rattacher comme rapport
        <select name="documentId" required>
          {documents.map((d) => (
            <option key={d.id} value={d.id}>
              {d.titre}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={enCours} className={styles.boutonSecondaire}>
        Rattacher le rapport
      </button>
      <Retour etat={etat} />
    </form>
  );
}
