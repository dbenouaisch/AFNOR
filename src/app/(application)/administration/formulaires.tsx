'use client';

import { useActionState } from 'react';
import styles from '../coquille.module.css';
import {
  ajouterCentre,
  ajouterRegion,
  ajouterSociete,
  reglerSeuils,
  type EtatAdmin,
} from './actions';

const VIDE: EtatAdmin = {};

function Retour({ etat }: { etat: EtatAdmin }) {
  if (etat.erreur)
    return (
      <p role="alert" className={styles.erreur}>
        {etat.erreur}
      </p>
    );
  if (etat.ok)
    return (
      <p role="status" className={styles.succes}>
        {etat.ok}
      </p>
    );
  return null;
}

interface Option {
  id: string;
  nom: string;
}

export function FormulaireSeuils({
  aPrioriser,
  bienParti,
}: {
  aPrioriser: number;
  bienParti: number;
}) {
  const [etat, action, enCours] = useActionState(reglerSeuils, VIDE);
  return (
    <form action={action} className={styles.formulaire}>
      <label className={styles.champ}>
        « À prioriser » sous (%)
        <input
          name="aPrioriser"
          type="number"
          min={0}
          max={100}
          step="0.1"
          defaultValue={aPrioriser}
          required
        />
      </label>
      <label className={styles.champ}>
        « Bien parti » dès (%)
        <input
          name="bienParti"
          type="number"
          min={0}
          max={100}
          step="0.1"
          defaultValue={bienParti}
          required
        />
      </label>
      <button type="submit" disabled={enCours} className={styles.bouton}>
        Enregistrer
      </button>
      <Retour etat={etat} />
    </form>
  );
}

export function FormulaireSociete() {
  const [etat, action, enCours] = useActionState(ajouterSociete, VIDE);
  return (
    <form action={action} className={styles.formulaire}>
      <label className={styles.champ}>
        Nom de la société
        <input name="nom" required />
      </label>
      <label className={styles.champ}>
        Type
        <select name="type" defaultValue="FRANCHISEE">
          <option value="FRANCHISEE">Franchisée</option>
          <option value="INTEGREE">Intégrée</option>
        </select>
      </label>
      <button type="submit" disabled={enCours} className={styles.bouton}>
        Ajouter
      </button>
      <Retour etat={etat} />
    </form>
  );
}

export function FormulaireRegion() {
  const [etat, action, enCours] = useActionState(ajouterRegion, VIDE);
  return (
    <form action={action} className={styles.formulaire}>
      <label className={styles.champ}>
        Nom de la région
        <input name="nom" required />
      </label>
      <button type="submit" disabled={enCours} className={styles.bouton}>
        Ajouter
      </button>
      <Retour etat={etat} />
    </form>
  );
}

export function FormulaireCentre({ societes, regions }: { societes: Option[]; regions: Option[] }) {
  const [etat, action, enCours] = useActionState(ajouterCentre, VIDE);
  return (
    <form action={action} className={styles.formulaire}>
      <label className={styles.champ}>
        Nom du centre
        <input name="nom" required />
      </label>
      <label className={styles.champ}>
        Ville
        <input name="ville" required />
      </label>
      <label className={styles.champ}>
        Département
        <input name="departement" placeholder="42" required />
      </label>
      <label className={styles.champ}>
        Type
        <select name="type" defaultValue="FRANCHISE">
          <option value="FRANCHISE">Franchise</option>
          <option value="SUCCURSALE">Succursale</option>
        </select>
      </label>
      <label className={styles.champ}>
        Société
        <select name="societeId" required>
          {societes.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nom}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.champ}>
        Région
        <select name="regionId" required>
          {regions.map((r) => (
            <option key={r.id} value={r.id}>
              {r.nom}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={enCours} className={styles.bouton}>
        Ajouter
      </button>
      <Retour etat={etat} />
    </form>
  );
}
