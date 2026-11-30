'use client';

import { useActionState, useState } from 'react';
import styles from '../coquille.module.css';
import {
  ajouterCentre,
  ajouterRegion,
  ajouterSociete,
  deconnecterDropbox,
  reglerDropbox,
  reglerMessagerie,
  reglerSeuils,
  revenirDropbox,
  revenirMessagerie,
  testerConnexionDropbox,
  testerMessagerie,
  type EtatAdmin,
} from './actions';
import carte from './carte.module.css';
import { apercuEntetes } from './cartes/apercu';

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

// --- Carte « E-mails et notifications » ---
// Aucun secret n'arrive ici : le serveur ne transmet que « mot de passe défini » et sa date.

export interface ValeursMessagerie {
  hote: string;
  port: number | null;
  chiffrement: 'TLS' | 'STARTTLS' | 'AUCUN';
  identifiant: string;
  adresseExpediteur: string;
  nomExpediteur: string;
  adresseReponse: string;
}

export interface MotDePasseMessagerie {
  defini: boolean;
  /** Date d'enregistrement en base (jj/mm/aaaa) ; `null` quand il vient de la configuration du serveur. */
  le: string | null;
}

// Le bouton cliqué (name="intention") choisit l'action : enregistrer ou envoyer un e-mail de test.
const actionMessagerie = async (e: EtatAdmin, f: FormData) =>
  f.get('intention') === 'tester' ? testerMessagerie(e, f) : reglerMessagerie(e, f);

export function FormulaireMessagerie({
  valeurs,
  motDePasse,
}: {
  valeurs: ValeursMessagerie;
  motDePasse: MotDePasseMessagerie;
}) {
  const [etat, action, enCours] = useActionState(actionMessagerie, VIDE);
  const [remplacer, setRemplacer] = useState(!motDePasse.defini);
  const [nom, setNom] = useState(valeurs.nomExpediteur);
  const [adresse, setAdresse] = useState(valeurs.adresseExpediteur);
  const [reponse, setReponse] = useState(valeurs.adresseReponse);
  const apercu = apercuEntetes({
    nomExpediteur: nom.trim(),
    adresseExpediteur: adresse.trim(),
    adresseReponse: reponse.trim(),
  });
  return (
    <form action={action} className={styles.formulaire}>
      <label className={styles.champ}>
        Serveur SMTP
        <input name="hote" defaultValue={valeurs.hote} placeholder="smtp.exemple.fr" required />
      </label>
      <label className={styles.champ}>
        Port
        <input
          name="port"
          type="number"
          min={1}
          max={65535}
          defaultValue={valeurs.port ?? 587}
          required
        />
      </label>
      <label className={styles.champ}>
        Chiffrement
        <select name="chiffrement" defaultValue={valeurs.chiffrement}>
          <option value="TLS">TLS implicite (souvent port 465)</option>
          <option value="STARTTLS">STARTTLS (souvent port 587)</option>
          <option value="AUCUN">Aucun (déconseillé)</option>
        </select>
      </label>
      <label className={styles.champ}>
        Identifiant
        <input name="identifiant" defaultValue={valeurs.identifiant} autoComplete="off" />
      </label>
      {remplacer ? (
        <label className={styles.champ}>
          Mot de passe ou clé d’API
          <input name="motDePasse" type="password" autoComplete="new-password" />
        </label>
      ) : (
        <p className={carte.ligne}>
          <span>
            Mot de passe ou clé d’API :{' '}
            {motDePasse.le
              ? `Défini le ${motDePasse.le}`
              : 'défini dans la configuration du serveur'}
          </span>
          <button
            type="button"
            className={styles.boutonSecondaire}
            onClick={() => setRemplacer(true)}
          >
            Remplacer
          </button>
        </p>
      )}
      <label className={styles.champ}>
        Adresse d’expédition
        <input
          name="adresseExpediteur"
          type="email"
          value={adresse}
          onChange={(e) => setAdresse(e.target.value)}
          required
        />
      </label>
      <label className={styles.champ}>
        Nom d’expéditeur
        <input
          name="nomExpediteur"
          value={nom}
          onChange={(e) => setNom(e.target.value)}
          maxLength={120}
          required
        />
      </label>
      <label className={styles.champ}>
        Adresse de réponse (facultative)
        <input
          name="adresseReponse"
          type="email"
          value={reponse}
          onChange={(e) => setReponse(e.target.value)}
        />
      </label>
      <dl className={carte.apercu} aria-label="Aperçu des en-têtes" aria-live="polite">
        <div>
          <dt>From:</dt>
          <dd>{apercu.from}</dd>
        </div>
        <div>
          <dt>Reply-To:</dt>
          <dd>{apercu.replyTo ?? '(aucun : réponses vers l’expéditeur)'}</dd>
        </div>
      </dl>
      <p className={carte.aide}>
        L’e-mail de test part vers votre adresse avec les valeurs saisies, sans les enregistrer.
        Champ mot de passe vide : celui qui est enregistré est réutilisé s’il s’agit du même
        serveur, port et identifiant.
      </p>
      <div className={carte.ligne}>
        <button
          type="submit"
          name="intention"
          value="enregistrer"
          disabled={enCours}
          className={styles.bouton}
        >
          Enregistrer
        </button>
        <button
          type="submit"
          name="intention"
          value="tester"
          disabled={enCours}
          className={styles.boutonSecondaire}
        >
          Envoyer un e-mail de test
        </button>
      </div>
      <Retour etat={etat} />
    </form>
  );
}

export function RevenirMessagerie() {
  const [etat, action, enCours] = useActionState(revenirMessagerie, VIDE);
  return (
    <form action={action} className={styles.formulaire}>
      <button type="submit" disabled={enCours} className={styles.boutonSecondaire}>
        Revenir à la configuration du serveur
      </button>
      <Retour etat={etat} />
    </form>
  );
}

// --- Carte « Intégrations et stockage » ---

export function FormulaireDropbox({
  sousDossier,
  actif,
  verrouille,
}: {
  sousDossier: string;
  actif: boolean;
  verrouille: boolean;
}) {
  const [etat, action, enCours] = useActionState(reglerDropbox, VIDE);
  return (
    <form action={action} className={styles.formulaire}>
      <label className={styles.champ}>
        Sous-dossier (facultatif)
        <input
          name="sousDossier"
          defaultValue={sousDossier}
          disabled={verrouille}
          aria-describedby="aide-sous-dossier"
          placeholder="preuves/2026"
        />
      </label>
      {verrouille ? <input type="hidden" name="sousDossier" value={sousDossier} /> : null}
      <label className={styles.champ}>
        Dépôts
        <select name="actif" defaultValue={String(actif)}>
          <option value="true">Actif</option>
          <option value="false">Inactif</option>
        </select>
      </label>
      <p id="aide-sous-dossier" className={carte.aide}>
        {verrouille
          ? 'Des documents sont déjà enregistrés : le sous-dossier ne peut plus être modifié.'
          : 'Lettres, chiffres, « - » et « _ », segments séparés par « / ». Ajouté sous le dossier de l’application.'}{' '}
        Inactif : les nouveaux dépôts sont refusés, les documents existants restent lisibles.
      </p>
      <button type="submit" disabled={enCours} className={styles.bouton}>
        Enregistrer
      </button>
      <Retour etat={etat} />
    </form>
  );
}

const actionDropbox = async (_e: EtatAdmin, f: FormData) => {
  switch (f.get('intention')) {
    case 'deconnecter':
      return deconnecterDropbox();
    case 'revenir':
      return revenirDropbox();
    default:
      return testerConnexionDropbox();
  }
};

export function ActionsDropbox({
  peutDeconnecter,
  peutRevenir,
}: {
  peutDeconnecter: boolean;
  peutRevenir: boolean;
}) {
  const [etat, action, enCours] = useActionState(actionDropbox, VIDE);
  return (
    <form action={action}>
      <div className={carte.ligne}>
        <button
          type="submit"
          name="intention"
          value="tester"
          disabled={enCours}
          className={styles.boutonSecondaire}
        >
          Tester la connexion
        </button>
        {peutDeconnecter ? (
          <button
            type="submit"
            name="intention"
            value="deconnecter"
            disabled={enCours}
            className={styles.boutonSecondaire}
          >
            Déconnecter
          </button>
        ) : null}
        {peutRevenir ? (
          <button
            type="submit"
            name="intention"
            value="revenir"
            disabled={enCours}
            className={styles.boutonSecondaire}
          >
            Revenir à la configuration du serveur
          </button>
        ) : null}
      </div>
      <Retour etat={etat} />
    </form>
  );
}
