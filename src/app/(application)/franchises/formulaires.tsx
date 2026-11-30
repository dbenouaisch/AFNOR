'use client';

import { useActionState, useState, useTransition } from 'react';
import styles from '../gestion/gestion.module.css';
import {
  changerEtat,
  creer,
  detacher,
  enregistrerCentre,
  enregistrerContact,
  enregistrerEmail,
  rattacher,
  transferer,
  type EtatFranchise,
} from './actions';
import local from './franchises.module.css';

const VIDE: EtatFranchise = {};
type CentreChoix = { id: string; nom: string; ville: string };

function Retour({ etat }: { etat: EtatFranchise }) {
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

export function FormulaireNouveauFranchise({ centres }: { centres: CentreChoix[] }) {
  const [etat, action, enCours] = useActionState(creer, VIDE);
  return (
    <form action={action} className={styles.formulaire}>
      <div className={styles.champs}>
        <label className={styles.champ}>
          Prénom
          <input name="prenom" required autoComplete="off" />
        </label>
        <label className={styles.champ}>
          Nom
          <input name="nom" required autoComplete="off" />
        </label>
        <label className={styles.champ}>
          E-mail (sera son identifiant de connexion)
          <input name="email" type="email" required placeholder="prenom.nom@exemple.fr" />
        </label>
        <label className={styles.champ}>
          Téléphone direct
          <input name="telephone" type="tel" required placeholder="06 12 34 56 78" />
        </label>
      </div>
      <fieldset className={local.centres}>
        <legend>Centres possédés (au moins un)</legend>
        {centres.length === 0 ? (
          <p className={styles.vide}>Tous les centres franchisés ont déjà un propriétaire.</p>
        ) : (
          centres.map((c) => (
            <label key={c.id} className={local.case}>
              <input type="checkbox" name="centres" value={c.id} />
              <span>
                {c.nom} <small>{c.ville}</small>
              </span>
            </label>
          ))
        )}
      </fieldset>
      <div className={styles.pied}>
        <button type="submit" disabled={enCours} className={styles.principal}>
          {enCours ? 'Création…' : 'Créer et inviter'}
        </button>
        <span className={styles.aide}>
          Il reçoit un lien pour choisir son mot de passe ; l’accès à ses centres s’ouvre à
          l’acceptation.
        </span>
      </div>
      <Retour etat={etat} />
    </form>
  );
}

export function FormulaireContact({
  id,
  nom,
  prenom,
  telephone,
  notes,
  entreeLe,
}: {
  id: string;
  nom: string;
  prenom: string;
  telephone: string;
  notes: string;
  entreeLe: string;
}) {
  const [etat, action, enCours] = useActionState(enregistrerContact.bind(null, id), VIDE);
  return (
    <form action={action} className={styles.formulaire}>
      <div className={styles.champs}>
        <label className={styles.champ}>
          Nom
          <input name="nom" required maxLength={100} defaultValue={nom} autoComplete="off" />
        </label>
        <label className={styles.champ}>
          Prénom
          <input name="prenom" required maxLength={100} defaultValue={prenom} autoComplete="off" />
        </label>
      </div>
      <div className={styles.champs}>
        <label className={styles.champ}>
          Téléphone direct
          <input name="telephone" type="tel" required defaultValue={telephone} />
        </label>
        <label className={styles.champ}>
          Entrée dans le réseau
          <input name="entreeLe" type="date" defaultValue={entreeLe} />
        </label>
      </div>
      <label className={styles.champ}>
        Notes internes
        <textarea name="notes" rows={3} defaultValue={notes} maxLength={2000} />
      </label>
      <div className={styles.pied}>
        <button type="submit" disabled={enCours} className={styles.principal}>
          {enCours ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </div>
      <Retour etat={etat} />
    </form>
  );
}

export function FormulaireEmail({ id, email }: { id: string; email: string }) {
  const [etat, action, enCours] = useActionState(enregistrerEmail.bind(null, id), VIDE);
  return (
    <form action={action} className={styles.formulaire}>
      <label className={styles.champ}>
        E-mail de connexion
        <input name="email" type="email" required defaultValue={email} />
      </label>
      <div className={styles.pied}>
        <button type="submit" disabled={enCours} className={styles.principal}>
          {enCours ? 'Modification…' : 'Modifier l’adresse'}
        </button>
        <span className={styles.aide}>
          C’est son identifiant : la personne devra se reconnecter, l’ancienne et la nouvelle
          adresse sont prévenues.
        </span>
      </div>
      <Retour etat={etat} />
    </form>
  );
}

export function FormulaireRattacher({ id, centres }: { id: string; centres: CentreChoix[] }) {
  const [etat, action, enCours] = useActionState(rattacher.bind(null, id), VIDE);
  if (centres.length === 0) {
    return <p className={styles.vide}>Aucun centre franchisé sans propriétaire.</p>;
  }
  return (
    <form action={action} className={local.ligne}>
      <label className={styles.champ}>
        Ajouter un centre (sans propriétaire)
        <select name="centre" required defaultValue="">
          <option value="" disabled>
            Choisir…
          </option>
          {centres.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nom} · {c.ville}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={enCours} className={styles.principal}>
        Ajouter
      </button>
      <Retour etat={etat} />
    </form>
  );
}

export function ActionsCentre({
  franchiseId,
  centreId,
  autres,
}: {
  franchiseId: string;
  centreId: string;
  autres: { id: string; nom: string }[];
}) {
  const [etat, setEtat] = useState<EtatFranchise>(VIDE);
  const [vers, setVers] = useState('');
  const [enCours, demarrer] = useTransition();
  const lancer = (f: () => Promise<EtatFranchise>) => demarrer(async () => setEtat(await f()));
  return (
    <span className={styles.boutons}>
      <button
        type="button"
        disabled={enCours}
        onClick={() => lancer(() => detacher(franchiseId, centreId))}
      >
        Retirer
      </button>
      <select
        aria-label="Transférer vers"
        value={vers}
        onChange={(e) => setVers(e.target.value)}
        className={local.selectCompact}
      >
        <option value="">Transférer vers…</option>
        {autres.map((a) => (
          <option key={a.id} value={a.id}>
            {a.nom}
          </option>
        ))}
      </select>
      <button
        type="button"
        disabled={enCours || !vers}
        onClick={() => lancer(() => transferer(franchiseId, centreId, vers))}
      >
        Transférer
      </button>
      {etat.erreur ? (
        <span role="alert" className={styles.erreur}>
          {etat.erreur}
        </span>
      ) : null}
    </span>
  );
}

export function FormulaireCentre({
  franchiseId,
  centre,
}: {
  franchiseId: string;
  centre: { id: string; code: string; adresse: string; codePostal: string; telephone: string };
}) {
  const [etat, action, enCours] = useActionState(
    enregistrerCentre.bind(null, franchiseId, centre.id),
    VIDE,
  );
  return (
    <form action={action} className={styles.formulaire}>
      <div className={styles.champs}>
        <label className={styles.champ}>
          Code centre
          <input name="code" defaultValue={centre.code} placeholder="ex. RN-01" />
        </label>
        <label className={styles.champ}>
          Adresse
          <input name="adresse" defaultValue={centre.adresse} />
        </label>
        <label className={styles.champ}>
          Code postal
          <input name="codePostal" defaultValue={centre.codePostal} inputMode="numeric" />
        </label>
        <label className={styles.champ}>
          Téléphone du centre
          <input name="telephone" type="tel" defaultValue={centre.telephone} />
        </label>
      </div>
      <div className={styles.pied}>
        <button type="submit" disabled={enCours} className={styles.principal}>
          Enregistrer
        </button>
      </div>
      <Retour etat={etat} />
    </form>
  );
}

export function BoutonEtat({ id, actif }: { id: string; actif: boolean }) {
  const [etat, setEtat] = useState<EtatFranchise>(VIDE);
  const [confirmer, setConfirmer] = useState(false);
  const [enCours, demarrer] = useTransition();
  const lancer = () => demarrer(async () => setEtat(await changerEtat(id, !actif)));
  return (
    <div className={styles.formulaire}>
      {actif && confirmer ? (
        <p className={styles.aide}>
          Tous ses centres seront libérés et ses accès fermés. Confirmer ?
        </p>
      ) : null}
      <span className={styles.boutons}>
        {actif && !confirmer ? (
          <button type="button" className={styles.danger} onClick={() => setConfirmer(true)}>
            Désactiver le franchisé
          </button>
        ) : (
          <button
            type="button"
            disabled={enCours}
            className={actif ? styles.danger : undefined}
            onClick={lancer}
          >
            {actif ? 'Oui, désactiver' : 'Réactiver le franchisé'}
          </button>
        )}
        {actif && confirmer ? (
          <button type="button" onClick={() => setConfirmer(false)}>
            Annuler
          </button>
        ) : null}
      </span>
      <Retour etat={etat} />
    </div>
  );
}
