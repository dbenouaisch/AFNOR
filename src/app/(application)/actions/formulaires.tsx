'use client';

import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useRef, useState, useTransition } from 'react';
import styles from '../coquille.module.css';
import { annuler, creer, enregistrerSeance, rouvrir, valider, type EtatAction } from './actions';

function Retour({ etat }: { etat: EtatAction }) {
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

export function FormulaireCreation({
  centres,
  responsables,
}: {
  centres: { id: string; nom: string }[];
  responsables: { id: string; nom: string }[];
}) {
  const [etat, action, enCours] = useActionState(creer, {} as EtatAction);
  return (
    <form action={action} className={styles.formulaire}>
      <label className={styles.champ}>
        Centre
        <select name="centreId" required>
          {centres.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nom}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.champ}>
        Titre
        <input type="text" name="titre" required minLength={3} maxLength={200} />
      </label>
      <label className={styles.champ}>
        Pourquoi
        <input type="text" name="pourquoi" maxLength={1000} />
      </label>
      <label className={styles.champ}>
        Type
        <select name="type" defaultValue="AUTRE">
          <option value="CONTROLE_EFFICACITE">Contrôle d’efficacité</option>
          <option value="COMPTE_RENDU_MEDECIN">Compte rendu au médecin</option>
          <option value="RECLAMATION">Réclamation</option>
          <option value="DEPOT_PREUVE">Dépôt de preuve</option>
          <option value="AUTRE">Autre</option>
        </select>
      </label>
      <label className={styles.champ}>
        Échéance
        <input type="date" name="echeance" required />
      </label>
      <label className={styles.champ}>
        Responsable (facultatif, doit appartenir au centre)
        <select name="responsableId" defaultValue="">
          <option value="">Tout le centre</option>
          {responsables.map((r) => (
            <option key={`${r.id}-${r.nom}`} value={r.id}>
              {r.nom}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.champ}>
        Codes dossiers (facultatif, séparés par des espaces)
        <textarea name="codes" rows={2} />
      </label>
      <button type="submit" disabled={enCours} className={styles.bouton}>
        Créer l’action
      </button>
      <Retour etat={etat} />
    </form>
  );
}

export function BoutonAction({
  id,
  libelle,
  type,
}: {
  id: string;
  libelle: string;
  type: 'valider' | 'annuler';
}) {
  const [etat, action, enCours] = useActionState(
    (type === 'valider' ? valider : annuler).bind(null, id),
    {} as EtatAction,
  );
  return (
    <form action={action}>
      <button
        type="submit"
        disabled={enCours}
        className={type === 'valider' ? styles.bouton : styles.boutonSecondaire}
      >
        {libelle}
      </button>
      <Retour etat={etat} />
    </form>
  );
}

export function FormulaireReouverture({ id }: { id: string }) {
  const [etat, action, enCours] = useActionState(rouvrir.bind(null, id), {} as EtatAction);
  return (
    <form action={action} className={styles.formulaire}>
      <label className={styles.champ}>
        Motif de la réouverture
        <input type="text" name="motif" required minLength={3} maxLength={500} />
      </label>
      <button type="submit" disabled={enCours} className={styles.boutonSecondaire}>
        Rouvrir l’action
      </button>
      <Retour etat={etat} />
    </form>
  );
}

const LIBELLE_SEANCE = { M3: '3 mois', M6: '6 mois', M12: '12 mois' } as const;
const DELAI_AUTOSAVE_MS = 1500;

export function FormulaireSeance({
  actionId,
  dossierId,
  type,
  code,
  initial,
  modifiable,
}: {
  actionId: string;
  dossierId: string;
  type: 'M3' | 'M6' | 'M12';
  code: string;
  initial: {
    realisee: boolean;
    dateRealisee: string;
    evolution: string;
    satisfaction: string;
    note: string;
    confirme: boolean;
  };
  modifiable: boolean;
}) {
  const [etat, action, enCours] = useActionState(
    enregistrerSeance.bind(null, actionId, dossierId, type),
    {} as EtatAction,
  );
  // Enregistrement automatique (partiel, sans validation) après une pause de saisie : on ne perd rien si l'écran se ferme.
  const formulaire = useRef<HTMLFormElement>(null);
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [, demarrer] = useTransition();
  const [auto, setAuto] = useState('');
  useEffect(
    () => () => {
      if (minuteur.current) clearTimeout(minuteur.current);
    },
    [],
  );
  function planifierSauvegarde() {
    if (!modifiable) return;
    if (minuteur.current) clearTimeout(minuteur.current);
    setAuto('Modifications en attente…');
    minuteur.current = setTimeout(() => {
      if (!formulaire.current) return;
      const donnees = new FormData(formulaire.current);
      demarrer(async () => {
        const r = await enregistrerSeance(actionId, dossierId, type, {}, donnees);
        setAuto(r.erreur ? `Non enregistré : ${r.erreur}` : 'Enregistré automatiquement.');
      });
    }, DELAI_AUTOSAVE_MS);
  }
  return (
    <form
      action={action}
      ref={formulaire}
      onChange={planifierSauvegarde}
      className={styles.formulaire}
    >
      <fieldset disabled={!modifiable}>
        <legend>
          Dossier {code} · séance à {LIBELLE_SEANCE[type]}
        </legend>
        <label className={styles.champ}>
          Séance faite ?
          <select name="realisee" defaultValue={initial.realisee ? 'oui' : 'non'}>
            <option value="oui">Oui</option>
            <option value="non">Non</option>
          </select>
        </label>
        <label className={styles.champ}>
          Date de la séance
          <input type="date" name="dateRealisee" defaultValue={initial.dateRealisee} />
        </label>
        <label className={styles.champ}>
          Évolution de l’audition
          <select name="evolution" defaultValue={initial.evolution}>
            <option value="">À renseigner</option>
            <option value="STABLE">Stable</option>
            <option value="LEGERE_EVOLUTION">Légère évolution</option>
            <option value="ORIENTER_MEDECIN">À orienter vers un médecin</option>
          </select>
        </label>
        <label className={styles.champ}>
          Ressenti du patient
          <select name="satisfaction" defaultValue={initial.satisfaction}>
            <option value="">À renseigner</option>
            <option value="TRES_SATISFAIT">Très satisfait</option>
            <option value="SATISFAIT">Satisfait</option>
            <option value="MITIGE">Mitigé</option>
            <option value="PEU_SATISFAIT">Peu satisfait</option>
            <option value="PAS_SATISFAIT">Pas satisfait</option>
          </select>
        </label>
        <label className={styles.champ}>
          Note (sans nom de patient)
          <textarea name="note" rows={2} maxLength={1000} defaultValue={initial.note} />
        </label>
        <label className={styles.champ}>
          <input type="checkbox" name="confirme" defaultChecked={initial.confirme} /> Je confirme
          qu’aucun nom de patient n’est saisi
        </label>
        {modifiable ? (
          <>
            <button
              type="submit"
              name="intention"
              value="valider"
              disabled={enCours}
              className={styles.bouton}
            >
              Valider cette séance
            </button>{' '}
            <button
              type="submit"
              name="intention"
              value="plus-tard"
              disabled={enCours}
              className={styles.boutonSecondaire}
            >
              Continuer plus tard
            </button>
          </>
        ) : null}
        {auto ? (
          <p role="status" className={styles.autosave}>
            {auto}
          </p>
        ) : null}
        <Retour etat={etat} />
      </fieldset>
    </form>
  );
}

/** Dépôt d'une preuve rattachée à la tâche (PDF, image, document ; 25 Mo maximum). Le nom du fichier ne doit pas contenir de nom de patient. */
export function DepotPreuve({ actionId, centreId }: { actionId: string; centreId: string }) {
  const routeur = useRouter();
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [, demarrer] = useTransition();
  const [enCours, setEnCours] = useState(false);
  async function envoyer(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formulaire = e.currentTarget;
    const donnees = new FormData(formulaire);
    donnees.set('actionId', actionId);
    setEnCours(true);
    setMessage(null);
    try {
      const r = await fetch(`/api/centres/${centreId}/documents`, {
        method: 'POST',
        body: donnees,
      });
      const corps = (await r.json().catch(() => ({}))) as { erreur?: string };
      if (!r.ok) {
        setMessage({ ok: false, texte: corps.erreur ?? 'Le dépôt a échoué.' });
      } else {
        setMessage({ ok: true, texte: 'Preuve déposée.' });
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
        Titre de la preuve
        <input type="text" name="titre" required maxLength={160} />
      </label>
      <label className={styles.champ}>
        Fichier
        <input type="file" name="fichier" required accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx,.csv" />
      </label>
      <button type="submit" disabled={enCours} className={styles.bouton}>
        Déposer la preuve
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
