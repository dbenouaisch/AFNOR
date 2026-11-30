'use client';

import Link from 'next/link';
import { useActionState, useRef, useState } from 'react';
import { calculerEcheance } from '@/lib/verifications/regles';
import styles from '../../../coquille.module.css';
import controles from '../../controles.module.css';
import { annuler, enregistrer, type EtatVerification } from './actions';

const VIDE: EtatVerification = {};

export const TEXTE_CONFIRMATION_SANS_PREUVE =
  "Aucune preuve n'est jointe. Confirmez-vous avoir vérifié cet engagement ?";

export interface DocumentChoisissable {
  versionId: string;
  libelle: string;
  /** Jour AAAA-MM-JJ, ou null. */
  echeance: string | null;
  echu: boolean;
}

const formater = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'UTC' });

function Retour({ etat }: { etat: EtatVerification }) {
  return etat.erreur ? (
    <p role="alert" className={styles.erreur}>
      {etat.erreur}
    </p>
  ) : null;
}

export function FormulaireVerification({
  centreId,
  engagementId,
  documents,
  peutDeposer = false,
  dureeValiditeMois,
  aujourdhui,
  minimum,
}: {
  centreId: string;
  engagementId: string;
  documents: DocumentChoisissable[];
  /** Droit de déposer un fichier dans ce centre : affiche le lien « Déposer une preuve ». */
  peutDeposer?: boolean;
  dureeValiditeMois: number;
  /** Jours AAAA-MM-JJ calculés côté serveur (même valeur à l'hydratation). */
  aujourdhui: string;
  minimum: string;
}) {
  const [etat, action, enCours] = useActionState(enregistrer, VIDE);
  const [documentVersionId, setDocumentVersionId] = useState(
    documents.find((d) => !d.echu)?.versionId ?? '',
  );
  const [verifieLe, setVerifieLe] = useState(aujourdhui);
  const [commentaire, setCommentaire] = useState('');
  const boite = useRef<HTMLDialogElement>(null);

  const doc = documents.find((d) => d.versionId === documentVersionId);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(verifieLe)
    ? new Date(`${verifieLe}T00:00:00.000Z`)
    : null;
  const prevue =
    date && !Number.isNaN(date.getTime())
      ? calculerEcheance(
          date,
          dureeValiditeMois,
          doc?.echeance ? new Date(`${doc.echeance}T00:00:00.000Z`) : null,
        )
      : null;

  return (
    <form action={action} className={controles.verification}>
      <input type="hidden" name="centreId" value={centreId} />
      <input type="hidden" name="engagementId" value={engagementId} />
      <label className={styles.champ}>
        Preuve (dernière version du document)
        <select
          name="documentVersionId"
          value={documentVersionId}
          onChange={(e) => setDocumentVersionId(e.target.value)}
        >
          <option value="">Aucune preuve</option>
          {documents.map((d) => (
            <option key={d.versionId} value={d.versionId} disabled={d.echu}>
              {d.libelle}
              {d.echu ? ' (échu)' : ''}
            </option>
          ))}
        </select>
      </label>
      {peutDeposer ? (
        <p className={styles.note}>
          <Link href={`/centres/${centreId}/documents`}>Déposer une preuve</Link>
        </p>
      ) : null}
      <label className={styles.champ}>
        Date du contrôle
        <input
          name="verifieLe"
          type="date"
          min={minimum}
          max={aujourdhui}
          value={verifieLe}
          onChange={(e) => setVerifieLe(e.target.value)}
          required
        />
      </label>
      <label className={styles.champ}>
        Commentaire
        <textarea
          name="commentaire"
          rows={3}
          maxLength={2000}
          value={commentaire}
          onChange={(e) => setCommentaire(e.target.value)}
        />
      </label>
      <p className={controles.echeancePrevue} aria-live="polite">
        Échéance prévue : {prevue ? formater(prevue.echeance) : '—'}
        {prevue?.origine === 'DOCUMENT' ? ' (échéance du document)' : ''}
      </p>
      <Retour etat={etat} />
      <div>
        <button
          type="submit"
          disabled={enCours}
          className={styles.bouton}
          onClick={(e) => {
            if (!documentVersionId) {
              e.preventDefault();
              // Validation native d'abord (date requise, bornes) : la boîte ne s'ouvre que sur un formulaire valide.
              if (e.currentTarget.form?.reportValidity() === false) return;
              boite.current?.showModal();
            }
          }}
        >
          Enregistrer
        </button>
      </div>
      <dialog ref={boite} className={controles.boite} aria-label="Validation sans preuve">
        <p>{TEXTE_CONFIRMATION_SANS_PREUVE}</p>
        <div className={controles.boiteActions}>
          <button
            type="button"
            className={styles.boutonSecondaire}
            onClick={() => boite.current?.close()}
          >
            Annuler
          </button>
          <button
            type="submit"
            name="confirmeSansPreuve"
            value="1"
            className={styles.bouton}
            onClick={(e) => {
              // Envoi par requestSubmit : la validation native s'applique et ce bouton porte confirmeSansPreuve=1.
              e.preventDefault();
              boite.current?.close();
              e.currentTarget.form?.requestSubmit(e.currentTarget);
            }}
          >
            Confirmer
          </button>
        </div>
      </dialog>
    </form>
  );
}

export function FormulaireAnnulation({
  verificationId,
  centreId,
  engagementId,
}: {
  verificationId: string;
  centreId: string;
  engagementId: string;
}) {
  const [etat, action, enCours] = useActionState(annuler, VIDE);
  const [motif, setMotif] = useState('');
  return (
    <form action={action} className={controles.annulation}>
      <input type="hidden" name="verificationId" value={verificationId} />
      <input type="hidden" name="centreId" value={centreId} />
      <input type="hidden" name="engagementId" value={engagementId} />
      <label className={styles.champ}>
        Motif d’annulation
        <input name="motif" value={motif} onChange={(e) => setMotif(e.target.value)} required />
      </label>
      <button type="submit" disabled={enCours} className={styles.boutonSecondaire}>
        Annuler la vérification
      </button>
      <Retour etat={etat} />
    </form>
  );
}
