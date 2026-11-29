import { exigerDroit } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import { listerInvitationsGerants } from '@/lib/equipe/gerants';
import { Pastille, type VariantePastille } from '@/ui/pastille';
import styles from '../coquille.module.css';
import { FormulaireCompteParEmail } from '../comptes/formulaires';
import { BoutonsInvitation, FormulaireListeGerants, FormulaireUnGerant } from './formulaires';

export const metadata = { title: 'Gérants · Idéal Audition Qualité' };

const STATUT: Record<string, { texte: string; variante: VariantePastille }> = {
  ENVOYEE: { texte: 'En attente', variante: 'info' },
  ACCEPTEE: { texte: 'Acceptée', variante: 'ok' },
  EXPIREE: { texte: 'Expirée', variante: 'attention' },
  ANNULEE: { texte: 'Annulée', variante: 'neutre' },
};

export default async function PageGerants() {
  const acteur = await exigerDroit('GERANT_INVITER');
  const db = getDb();
  const [invitations, centres] = await Promise.all([
    listerInvitationsGerants(db, acteur),
    db.centre.findMany({ where: { actif: true }, orderBy: { nom: 'asc' }, select: { nom: true } }),
  ]);
  const date = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'UTC' });
  const attente = invitations.filter((i) => i.statut === 'ENVOYEE').length;
  const expirees = invitations.filter((i) => i.statut === 'EXPIREE').length;
  return (
    <>
      <header className={styles.entetePage}>
        <h1>Gérants des centres</h1>
        <span className={styles.sousTitre}>
          Invitez le gérant de chaque centre : il reçoit un lien pour choisir son mot de passe, puis
          invite lui-même son équipe. {attente} en attente, {expirees} expirée(s).
        </span>
      </header>

      <h2>Inviter un gérant</h2>
      <FormulaireUnGerant centres={centres.map((c) => c.nom)} />

      <h2>Inviter plusieurs gérants</h2>
      <FormulaireListeGerants />

      <h2>Suivi des invitations</h2>
      {invitations.length === 0 ? (
        <p className={styles.note}>Aucune invitation de gérant pour le moment.</p>
      ) : (
        <table className={styles.tableau}>
          <caption className="sr-only">Invitations de gérants</caption>
          <thead>
            <tr>
              <th scope="col">Centre</th>
              <th scope="col">E-mail</th>
              <th scope="col">Envoyée le</th>
              <th scope="col">Statut</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {invitations.map((i) => (
              <tr key={i.id}>
                <td>{i.centres.join(', ')}</td>
                <td>{i.email}</td>
                <td>{date(i.envoyeeLe)}</td>
                <td>
                  <Pastille variante={STATUT[i.statut]?.variante ?? 'neutre'}>
                    {STATUT[i.statut]?.texte ?? i.statut}
                  </Pastille>
                </td>
                <td>
                  {i.statut === 'ENVOYEE' || i.statut === 'EXPIREE' ? (
                    <BoutonsInvitation id={i.id} />
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>Mot de passe d’un compte</h2>
      <p className={styles.note}>
        Un lien envoyé par e-mail laisse le mot de passe actuel valable jusqu’à son usage. « Exiger
        un changement » ferme tout de suite les sessions de la personne et l’oblige à choisir un
        nouveau mot de passe à sa prochaine connexion. Vous ne voyez jamais le mot de passe d’un
        compte.
      </p>
      <FormulaireCompteParEmail />
    </>
  );
}
