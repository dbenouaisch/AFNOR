'use client';

import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useRef, useState, useTransition } from 'react';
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
  suivantId,
}: {
  auditId: string;
  pointId: string;
  libelle: string;
  statut: string;
  tacheLibelle: string;
  tacheEcheance: string;
  modifiable: boolean;
  /** Ancre du point suivant (absent pour le dernier point). */
  suivantId?: string;
}) {
  const [etat, action, enCours] = useActionState(
    enregistrerPoint.bind(null, auditId, pointId),
    {} as EtatAudit,
  );
  // « Valider et passer à la suivante » : enregistre, puis amène le point suivant à l'écran.
  const veutSuivant = useRef(false);
  useEffect(() => {
    if (etat.ok && veutSuivant.current && suivantId) {
      veutSuivant.current = false;
      const cible = document.getElementById(suivantId);
      cible?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      cible?.querySelector<HTMLElement>('input[type="radio"]')?.focus({ preventScroll: true });
    } else if (etat.erreur) {
      veutSuivant.current = false;
    }
  }, [etat, suivantId]);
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
          <>
            {suivantId ? (
              <button
                type="submit"
                disabled={enCours}
                className={styles.bouton}
                onClick={() => {
                  veutSuivant.current = true;
                }}
              >
                Valider et passer à la suivante
              </button>
            ) : null}{' '}
            <button
              type="submit"
              disabled={enCours}
              className={suivantId ? styles.boutonSecondaire : styles.bouton}
              onClick={() => {
                veutSuivant.current = false;
              }}
            >
              {suivantId ? 'Enregistrer ce point' : 'Valider ce dernier point'}
            </button>
          </>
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

/** Dépôt direct du rapport d'audit (PDF, document ; 25 Mo maximum), rattaché à l'audit dès l'envoi. */
export function DepotRapport({ auditId }: { auditId: string }) {
  const routeur = useRouter();
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [, demarrer] = useTransition();
  const [enCours, setEnCours] = useState(false);
  async function envoyer(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formulaire = e.currentTarget;
    setEnCours(true);
    setMessage(null);
    try {
      const r = await fetch(`/api/audits/${auditId}/rapport`, {
        method: 'POST',
        body: new FormData(formulaire),
      });
      const corps = (await r.json().catch(() => ({}))) as { erreur?: string };
      if (!r.ok) {
        setMessage({ ok: false, texte: corps.erreur ?? 'Le dépôt a échoué.' });
      } else {
        setMessage({ ok: true, texte: 'Rapport déposé et rattaché.' });
        formulaire.reset();
        demarrer(() => routeur.refresh());
      }
    } catch {
      setMessage({ ok: false, texte: 'Réseau indisponible : réessayez.' });
    } finally {
      setEnCours(false);
    }
  }
  return (
    <form onSubmit={envoyer} className={styles.formulaire}>
      <label className={styles.champ}>
        Titre (facultatif)
        <input type="text" name="titre" maxLength={160} />
      </label>
      <label className={styles.champ}>
        Fichier du rapport
        <input type="file" name="fichier" required accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg" />
      </label>
      <button type="submit" disabled={enCours} className={styles.bouton}>
        Déposer le rapport
      </button>
      {message ? (
        <p
          role={message.ok ? 'status' : 'alert'}
          className={message.ok ? styles.succes : styles.erreur}
        >
          {message.texte}
        </p>
      ) : null}
    </form>
  );
}
