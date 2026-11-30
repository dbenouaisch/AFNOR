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

export function FormulaireCentre({
  societes,
  regions,
  departements,
}: {
  societes: Option[];
  regions: Option[];
  departements: Option[];
}) {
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
        <select name="departement" required defaultValue="">
          <option value="" disabled>
            Choisir…
          </option>
          {departements.map((d) => (
            <option key={d.id} value={d.id}>
              {d.nom}
            </option>
          ))}
        </select>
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
        <select name="regionId" defaultValue="">
          <option value="">Selon le département (par défaut)</option>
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
// Aucun secret n'arrive ici : le serveur ne transmet que « mot de passe défini » et la date des réglages.
// Tous les champs sont contrôlés : React 19 réinitialise les champs non contrôlés après une action de
// formulaire, ce qui effacerait la saisie après un e-mail de test ou une erreur de validation.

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
  /** Un mot de passe est enregistré dans l'application (jamais vrai pour la configuration du serveur). */
  defini: boolean;
  /** Date de dernière modification des réglages (jj/mm/aaaa), ou `null`. */
  reglagesModifiesLe: string | null;
}

/** `enregistrements` : nombre d'enregistrements réussis, pour vider le mot de passe saisi après chacun. */
type EtatFormMessagerie = EtatAdmin & { enregistrements?: number };

/**
 * Le bouton cliqué (name="intention") choisit l'action : enregistrer ou envoyer un e-mail de test. Seul un
 * enregistrement réussi incrémente le compteur : après un test, la saisie (mot de passe compris) est conservée.
 */
export async function actionMessagerie(
  e: EtatFormMessagerie,
  f: FormData,
): Promise<EtatFormMessagerie> {
  const n = e.enregistrements ?? 0;
  if (f.get('intention') === 'tester')
    return { ...(await testerMessagerie(e, f)), enregistrements: n };
  const r = await reglerMessagerie(e, f);
  return { ...r, enregistrements: r.erreur ? n : n + 1 };
}

interface Connexion {
  hote: string;
  port: string;
  chiffrement: string;
  identifiant: string;
}

/**
 * Mot de passe obligatoire à l'enregistrement : identifiant renseigné et aucun mot de passe enregistré, ou
 * connexion modifiée (le mot de passe enregistré ne vaut que pour le même serveur, port, chiffrement et identifiant).
 */
export function motDePasseObligatoire(
  initiales: ValeursMessagerie,
  c: Connexion,
  defini: boolean,
): boolean {
  if (c.identifiant.trim() === '') return false;
  if (!defini) return true;
  return (
    c.hote.trim() !== initiales.hote ||
    Number(c.port) !== (initiales.port ?? 587) ||
    c.chiffrement !== initiales.chiffrement ||
    c.identifiant.trim() !== initiales.identifiant
  );
}

/**
 * Champ mot de passe, avec son propre état : le formulaire le remonte (nouvelle `key`) après chaque enregistrement
 * réussi, ce qui vide la saisie et referme « Remplacer » quand un mot de passe est enregistré.
 */
export function ChampMotDePasse({ defini, requis }: { defini: boolean; requis: boolean }) {
  const [remplacer, setRemplacer] = useState(!defini);
  const [secret, setSecret] = useState('');
  // Connexion modifiée avec un identifiant : le mot de passe devient obligatoire, le champ s'ouvre de lui-même
  // (et reste ouvert, pour ne pas perdre une saisie si la connexion redevient identique).
  if (requis && !remplacer) setRemplacer(true);
  if (!remplacer && !requis)
    return (
      <p className={carte.ligne}>
        <span>Mot de passe ou clé d’API : défini</span>
        <button
          type="button"
          className={styles.boutonSecondaire}
          onClick={() => setRemplacer(true)}
        >
          Remplacer
        </button>
      </p>
    );
  return (
    <label className={styles.champ}>
      Mot de passe ou clé d’API
      <input
        name="motDePasse"
        type="password"
        autoComplete="new-password"
        value={secret}
        onChange={(e) => setSecret(e.target.value)}
        required={requis}
      />
    </label>
  );
}

export function FormulaireMessagerie({
  valeurs,
  motDePasse,
}: {
  valeurs: ValeursMessagerie;
  motDePasse: MotDePasseMessagerie;
}) {
  const [etat, action, enCours] = useActionState<EtatFormMessagerie, FormData>(
    actionMessagerie,
    VIDE,
  );
  const [hote, setHote] = useState(valeurs.hote);
  const [port, setPort] = useState(String(valeurs.port ?? 587));
  const [chiffrement, setChiffrement] = useState<string>(valeurs.chiffrement);
  const [identifiant, setIdentifiant] = useState(valeurs.identifiant);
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
        <input
          name="hote"
          value={hote}
          onChange={(e) => setHote(e.target.value)}
          placeholder="smtp.exemple.fr"
          required
        />
      </label>
      <label className={styles.champ}>
        Port
        <input
          name="port"
          type="number"
          min={1}
          max={65535}
          value={port}
          onChange={(e) => setPort(e.target.value)}
          required
        />
      </label>
      <label className={styles.champ}>
        Chiffrement
        <select
          name="chiffrement"
          value={chiffrement}
          onChange={(e) => setChiffrement(e.target.value)}
        >
          <option value="TLS">TLS implicite (souvent port 465)</option>
          <option value="STARTTLS">STARTTLS (souvent port 587)</option>
          <option value="AUCUN">Aucun (déconseillé)</option>
        </select>
      </label>
      <label className={styles.champ}>
        Identifiant
        <input
          name="identifiant"
          value={identifiant}
          onChange={(e) => setIdentifiant(e.target.value)}
          autoComplete="off"
          aria-describedby="aide-identifiant"
        />
      </label>
      <p id="aide-identifiant" className={carte.aide}>
        Visible des administrateurs ; si votre fournisseur utilise la clé API comme identifiant,
        saisissez-la dans le mot de passe si possible.
      </p>
      <ChampMotDePasse
        key={etat.enregistrements ?? 0}
        defini={motDePasse.defini}
        requis={motDePasseObligatoire(
          valeurs,
          { hote, port, chiffrement, identifiant },
          motDePasse.defini,
        )}
      />
      {motDePasse.reglagesModifiesLe ? (
        <p className={carte.aide}>Réglages modifiés le {motDePasse.reglagesModifiesLe}.</p>
      ) : null}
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
          <dd>{adresse.trim() ? apercu.from : '(saisissez l’adresse d’expédition)'}</dd>
        </div>
        <div>
          <dt>Reply-To:</dt>
          <dd>{apercu.replyTo ?? '(aucun : réponses vers l’expéditeur)'}</dd>
        </div>
      </dl>
      <p className={carte.aide}>
        L’e-mail de test part vers votre adresse avec les valeurs saisies, sans les enregistrer.
        Champ mot de passe vide : celui qui est enregistré est réutilisé s’il s’agit du même
        serveur, port, chiffrement et identifiant.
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

/**
 * Bouton à deux temps : le premier clic demande confirmation, le second soumet le formulaire avec
 * `intention`. Évite une déconnexion ou un retour au serveur sur un clic malheureux.
 */
function BoutonConfirme({
  intention,
  libelle,
  confirmation,
  enCours,
}: {
  intention: string;
  libelle: string;
  confirmation: string;
  enCours: boolean;
}) {
  const [aConfirmer, setAConfirmer] = useState(false);
  if (!aConfirmer)
    return (
      <button
        type="button"
        disabled={enCours}
        className={styles.boutonSecondaire}
        onClick={() => setAConfirmer(true)}
      >
        {libelle}
      </button>
    );
  return (
    <span className={carte.ligne} role="group" aria-label={libelle}>
      <span>{confirmation}</span>
      <button
        type="submit"
        name="intention"
        value={intention}
        disabled={enCours}
        className={styles.bouton}
        onClick={() => setTimeout(() => setAConfirmer(false))}
      >
        Confirmer
      </button>
      <button
        type="button"
        className={styles.boutonSecondaire}
        onClick={() => setAConfirmer(false)}
      >
        Annuler
      </button>
    </span>
  );
}

export function RevenirMessagerie() {
  const [etat, action, enCours] = useActionState(revenirMessagerie, VIDE);
  return (
    <form action={action} className={styles.formulaire}>
      <BoutonConfirme
        intention="revenir"
        libelle="Revenir à la configuration du serveur"
        confirmation="Les réglages enregistrés, mot de passe compris, seront supprimés."
        enCours={enCours}
      />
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
  const [dossier, setDossier] = useState(sousDossier);
  const [estActif, setEstActif] = useState(String(actif));
  return (
    <form action={action} className={styles.formulaire}>
      <label className={styles.champ}>
        Sous-dossier (facultatif)
        <input
          name="sousDossier"
          value={verrouille ? sousDossier : dossier}
          onChange={(e) => setDossier(e.target.value)}
          disabled={verrouille}
          aria-describedby="aide-sous-dossier"
          placeholder="preuves/2026"
        />
      </label>
      {verrouille ? <input type="hidden" name="sousDossier" value={sousDossier} /> : null}
      <label className={styles.champ}>
        Dépôts
        <select name="actif" value={estActif} onChange={(e) => setEstActif(e.target.value)}>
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
          <BoutonConfirme
            intention="deconnecter"
            libelle="Déconnecter"
            confirmation="Le jeton enregistré sera supprimé ; le jeton du serveur, s’il existe, reprend la main."
            enCours={enCours}
          />
        ) : null}
        {peutRevenir ? (
          <BoutonConfirme
            intention="revenir"
            libelle="Revenir à la configuration du serveur"
            confirmation="Les réglages Dropbox enregistrés (jeton, sous-dossier, actif) seront supprimés."
            enCours={enCours}
          />
        ) : null}
      </div>
      <Retour etat={etat} />
    </form>
  );
}
