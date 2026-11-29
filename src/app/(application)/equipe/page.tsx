import { exigerDroit } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import { LIBELLE_ROLE_CENTRE } from '@/lib/equipe/courrier-invitation';
import { invitationsEnCours, matriceEquipe } from '@/lib/equipe/service';
import styles from '../coquille.module.css';
import { annuler, modifierRole, renvoyer, retirer } from './actions';
import { FormulaireInvitation } from './formulaire';
import { BoutonsMotDePasse } from '../comptes/formulaires';

export const metadata = { title: 'Équipe et accès · Idéal Audition Qualité' };

const DEFINITIONS = [
  [
    'Gérant multi-centres',
    'Voit tous ses centres, gère les invitations et envoie les preuves au siège.',
  ],
  [
    'Responsable de centre',
    'Voit uniquement son centre, remplit les tâches, dépose les preuves et répond aux points à corriger.',
  ],
  [
    'Collaborateur',
    'Remplit les tâches qu’on lui assigne et dépose des fichiers. Ne voit pas le score ni les autres preuves.',
  ],
] as const;

function derniere(d: Date | null): string {
  return d ? d.toLocaleDateString('fr-FR') : 'Jamais';
}

export default async function PageEquipe() {
  const acteur = await exigerDroit('EQUIPE_LIRE');
  const db = getDb();
  const [m, invitations] = await Promise.all([
    matriceEquipe(db, acteur),
    invitationsEnCours(db, acteur),
  ]);
  return (
    <>
      <header className={styles.entetePage}>
        <h1>Équipe et accès</h1>
        <span className={styles.sousTitre}>
          Qui peut voir et remplir quoi, centre par centre.
          {m.peutEcrire ? '' : ' (Consultation seule.)'}
        </span>
      </header>
      <h2>Personnes et centres</h2>
      <table className={styles.tableau}>
        <thead>
          <tr>
            <th>Personne</th>
            {m.centres.map((c) => (
              <th key={c.id}>{c.nom}</th>
            ))}
            <th>Connexion</th>
            {m.peutEcrire ? <th>Mot de passe</th> : null}
          </tr>
        </thead>
        <tbody>
          {m.personnes.map((p) => (
            <tr key={p.id}>
              <td>
                <strong>
                  {p.prenom} {p.nom}
                  {p.id === acteur.id ? ' (vous)' : ''}
                </strong>
                <br />
                <small>{p.email}</small>
              </td>
              {m.centres.map((c) => {
                const role = p.roles[c.id];
                if (!role) {
                  return (
                    <td key={c.id}>
                      <span className={styles.pastille}>Aucun accès</span>
                    </td>
                  );
                }
                if (!m.peutEcrire || p.id === acteur.id) {
                  return (
                    <td key={c.id}>
                      <span className={styles.pastille}>{LIBELLE_ROLE_CENTRE[role]}</span>
                    </td>
                  );
                }
                return (
                  <td key={c.id}>
                    <form action={modifierRole}>
                      <input type="hidden" name="utilisateurId" value={p.id} />
                      <input type="hidden" name="centreId" value={c.id} />
                      <select
                        name="role"
                        defaultValue={role}
                        aria-label={`Rôle de ${p.prenom} ${p.nom} à ${c.nom}`}
                      >
                        <option value="GERANT">Gérant</option>
                        <option value="RESPONSABLE">Responsable</option>
                        <option value="COLLABORATEUR">Collaborateur</option>
                      </select>{' '}
                      <button type="submit" className={styles.boutonSecondaire}>
                        OK
                      </button>
                    </form>
                    <form action={retirer}>
                      <input type="hidden" name="utilisateurId" value={p.id} />
                      <input type="hidden" name="centreId" value={c.id} />
                      <button type="submit" className={styles.boutonSecondaire}>
                        Retirer
                      </button>
                    </form>
                  </td>
                );
              })}
              <td>{derniere(p.derniereConnexion)}</td>
              {m.peutEcrire ? (
                <td>
                  {p.id === acteur.id ? null : (
                    <BoutonsMotDePasse cibleId={p.id} nom={`${p.prenom} ${p.nom}`} />
                  )}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
      {m.peutEcrire ? (
        <>
          <h2>Inviter une personne</h2>
          <FormulaireInvitation centres={m.centres} />
          {invitations.length > 0 ? (
            <>
              <h2>Invitations en attente</h2>
              <table className={styles.tableau}>
                <thead>
                  <tr>
                    <th>Adresse</th>
                    <th>Rôle</th>
                    <th>Centres</th>
                    <th>Valable jusqu’au</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {invitations.map((i) => (
                    <tr key={i.id}>
                      <td>{i.email}</td>
                      <td>{LIBELLE_ROLE_CENTRE[i.role]}</td>
                      <td>{i.centres.join(', ')}</td>
                      <td>
                        {i.expireLe.toLocaleDateString('fr-FR')}
                        {i.statut === 'EXPIREE' ? ' (expirée)' : ''}
                      </td>
                      <td>
                        <form action={renvoyer}>
                          <input type="hidden" name="id" value={i.id} />
                          <button type="submit" className={styles.boutonSecondaire}>
                            Renvoyer
                          </button>
                        </form>
                        <form action={annuler}>
                          <input type="hidden" name="id" value={i.id} />
                          <button type="submit" className={styles.boutonSecondaire}>
                            Annuler
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : null}
        </>
      ) : null}
      <h2>Ce que chaque rôle peut faire</h2>
      <div className={styles.cartes}>
        {DEFINITIONS.map(([nom, texte]) => (
          <div key={nom} className={styles.carte}>
            <strong>{nom}</strong>
            <p>{texte}</p>
          </div>
        ))}
      </div>
      <p className={styles.note}>
        Les droits sont appliqués côté serveur : masquer un bouton ne remplace jamais la
        vérification.
      </p>
    </>
  );
}
