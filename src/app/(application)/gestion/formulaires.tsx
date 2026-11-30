'use client';

import { useActionState, useState, useTransition } from 'react';
import {
  annulerSiege,
  changerEtatSiege,
  inviterSiege,
  renvoyerSiege,
  type EtatGestion,
} from './actions';
import { LIBELLES_ROLE_SIEGE } from '@/lib/equipe/roles-siege';
import styles from './gestion.module.css';

const VIDE: EtatGestion = {};

function Retour({ etat }: { etat: EtatGestion }) {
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

export function FormulaireInvitationSiege({ regions }: { regions: { id: string; nom: string }[] }) {
  const [etat, action, enCours] = useActionState(inviterSiege, VIDE);
  const [role, setRole] = useState('SIEGE_QUALITE');
  return (
    <form action={action} className={styles.formulaire}>
      <div className={styles.champs}>
        <label className={styles.champ}>
          Adresse e-mail
          <input name="email" type="email" required placeholder="prenom.nom@idealaudition.fr" />
        </label>
        <label className={styles.champ}>
          Rôle
          <select name="role" value={role} onChange={(e) => setRole(e.target.value)}>
            {Object.entries(LIBELLES_ROLE_SIEGE).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        {role === 'DIRECTEUR_REGIONAL' ? (
          <label className={styles.champ}>
            Région
            <select name="region" required defaultValue="">
              <option value="" disabled>
                Choisir…
              </option>
              {regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nom}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      <div className={styles.pied}>
        <button type="submit" disabled={enCours} className={styles.principal}>
          {enCours ? 'Envoi…' : 'Envoyer l’invitation'}
        </button>
        <span className={styles.aide}>Le lien est personnel et valable 7 jours.</span>
      </div>
      <Retour etat={etat} />
    </form>
  );
}

export function BoutonsSiege({
  type,
  id,
  actif,
}: {
  type: 'invitation' | 'compte';
  id: string;
  actif?: boolean;
}) {
  const [etat, setEtat] = useState<EtatGestion>(VIDE);
  const [enCours, demarrer] = useTransition();
  const lancer = (f: () => Promise<EtatGestion>) => demarrer(async () => setEtat(await f()));
  return (
    <span className={styles.boutons}>
      {type === 'invitation' ? (
        <>
          <button type="button" disabled={enCours} onClick={() => lancer(() => renvoyerSiege(id))}>
            Renvoyer
          </button>
          <button type="button" disabled={enCours} onClick={() => lancer(() => annulerSiege(id))}>
            Annuler
          </button>
        </>
      ) : (
        <button
          type="button"
          disabled={enCours}
          className={actif ? styles.danger : undefined}
          onClick={() => lancer(() => changerEtatSiege(id, !actif))}
        >
          {actif ? 'Désactiver' : 'Réactiver'}
        </button>
      )}
      {etat.erreur ? (
        <span role="alert" className={styles.erreur}>
          {etat.erreur}
        </span>
      ) : null}
    </span>
  );
}
