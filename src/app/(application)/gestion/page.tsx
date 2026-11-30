import Link from 'next/link';
import { exigerSession } from '@/lib/acces/garde';
import {
  centresSansGerant,
  DEPUIS_ADMINISTRATION,
  entreesAdministration,
} from '@/lib/administration/acces';
import { getDb } from '@/lib/db';
import { libelleRole } from '@/lib/auth/redirection';
import { LIBELLES_ROLE_SIEGE, listerComptesSiege } from '@/lib/equipe/comptes-siege';
import { peut } from '@/lib/droits';
import { CarteKpi } from '@/ui/carte-kpi';
import { Pastille, type VariantePastille } from '@/ui/pastille';
import { BoutonsSiege, FormulaireInvitationSiege } from './formulaires';
import styles from './gestion.module.css';

export const metadata = { title: 'Administration · Idéal Audition Qualité' };

const STATUT: Record<string, { texte: string; variante: VariantePastille }> = {
  ENVOYEE: { texte: 'En attente', variante: 'info' },
  EXPIREE: { texte: 'Expirée', variante: 'attention' },
  ANNULEE: { texte: 'Annulée', variante: 'neutre' },
};

const date = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'UTC' });

export default async function PageAdministration() {
  const acteur = await exigerSession();
  const db = getDb();
  const entrees = entreesAdministration(acteur);
  const gereSiege = peut(acteur, 'COMPTE_SIEGE_GERER');
  const [siege, regions, sansGerant] = await Promise.all([
    gereSiege ? listerComptesSiege(db, acteur) : null,
    gereSiege ? db.region.findMany({ orderBy: { nom: 'asc' } }) : [],
    peut(acteur, 'GERANT_INVITER') ? centresSansGerant(db) : null,
  ]);
  const actifs = siege?.comptes.filter((c) => c.actif).length ?? 0;
  const admins = siege?.comptes.filter((c) => c.actif && c.roleGlobal === 'ADMIN').length ?? 0;
  const enAttente = siege?.invitations.filter((i) => i.statut === 'ENVOYEE').length ?? 0;
  const sansMfa = siege?.comptes.filter((c) => c.actif && !c.mfaActif).length ?? 0;

  return (
    <>
      <header className={styles.hero}>
        <div>
          <h1>Administration</h1>
          <p>
            Tout ce que votre profil vous permet de gérer, au même endroit. Les accès que vous
            n’avez pas n’apparaissent pas.
          </p>
        </div>
        <span className={styles.profil}>{libelleRole(acteur)}</span>
      </header>

      {siege || sansGerant !== null ? (
        <div className={styles.kpis}>
          {siege ? (
            <>
              <CarteKpi
                libelle="Comptes du siège actifs"
                valeur={String(actifs)}
                delta={`dont ${admins} administrateur(s)`}
              />
              <CarteKpi
                libelle="Invitations en attente"
                valeur={String(enAttente)}
                delta={enAttente > 0 ? 'Lien non encore utilisé' : 'Aucune en cours'}
                tonDelta={enAttente > 0 ? 'attention' : 'ok'}
              />
              <CarteKpi
                libelle="Sans double facteur"
                valeur={String(sansMfa)}
                delta={sansMfa > 0 ? 'À relancer' : 'Tous protégés'}
                tonDelta={sansMfa > 0 ? 'attention' : 'ok'}
              />
            </>
          ) : null}
          {sansGerant !== null ? (
            <CarteKpi
              libelle="Centres sans gérant"
              valeur={String(sansGerant)}
              delta={sansGerant > 0 ? 'Aucun gérant ni invitation' : 'Tous les centres couverts'}
              tonDelta={sansGerant > 0 ? 'attention' : 'ok'}
            />
          ) : null}
        </div>
      ) : null}

      <section className={styles.section} aria-labelledby="acces">
        <h2 id="acces">Vos accès</h2>
        <p className={styles.intro}>Chaque carte ouvre l’outil correspondant.</p>
        <div className={styles.grille}>
          {entrees.map((e) => (
            <Link
              key={e.id}
              href={e.href.startsWith('/') ? `${e.href}?${DEPUIS_ADMINISTRATION}` : e.href}
              className={styles.acces}
            >
              <span className={styles.accesTete}>
                <span className={styles.accesTitre}>{e.titre}</span>
                <span className={styles.portee}>{e.portee}</span>
              </span>
              <span className={styles.accesTexte}>{e.description}</span>
              <span className={styles.aller}>Ouvrir →</span>
            </Link>
          ))}
        </div>
      </section>

      {siege ? (
        <section className={styles.section} id="comptes-siege" aria-labelledby="titre-siege">
          <h2 id="titre-siege">Comptes du siège</h2>
          <p className={styles.intro}>
            Siège qualité, référents, contrôleurs, directeurs régionaux et administrateurs. La
            personne reçoit un lien pour choisir son mot de passe ; vous ne le voyez jamais.
          </p>
          <div className={styles.carte}>
            <FormulaireInvitationSiege regions={regions.map((r) => ({ id: r.id, nom: r.nom }))} />
          </div>

          <h3>Comptes</h3>
          <div className={`${styles.carte} ${styles.tableau}`}>
            <table>
              <caption className="sr-only">Comptes du siège</caption>
              <thead>
                <tr>
                  <th scope="col">Personne</th>
                  <th scope="col">Rôle</th>
                  <th scope="col">Dernière connexion</th>
                  <th scope="col">Double facteur</th>
                  <th scope="col">Statut</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {siege.comptes.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <span className={styles.identite}>
                        {c.prenom} {c.nom}
                        <small>{c.email}</small>
                      </span>
                    </td>
                    <td>
                      {LIBELLES_ROLE_SIEGE[c.roleGlobal]}
                      {c.region ? ` · ${c.region}` : ''}
                    </td>
                    <td>{c.derniereConnexion ? date(c.derniereConnexion) : 'Jamais'}</td>
                    <td>
                      <Pastille variante={c.mfaActif ? 'ok' : 'attention'}>
                        {c.mfaActif ? 'Actif' : 'Non activé'}
                      </Pastille>
                    </td>
                    <td>
                      <Pastille variante={c.actif ? 'ok' : 'neutre'}>
                        {c.actif ? 'Actif' : 'Désactivé'}
                      </Pastille>
                    </td>
                    <td>
                      {c.id === acteur.id ? (
                        <small>Vous</small>
                      ) : (
                        <BoutonsSiege type="compte" id={c.id} actif={c.actif} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3>Invitations</h3>
          {siege.invitations.length === 0 ? (
            <p className={styles.vide}>Aucune invitation en cours.</p>
          ) : (
            <div className={`${styles.carte} ${styles.tableau}`}>
              <table>
                <caption className="sr-only">Invitations du siège</caption>
                <thead>
                  <tr>
                    <th scope="col">E-mail</th>
                    <th scope="col">Rôle</th>
                    <th scope="col">Expire le</th>
                    <th scope="col">Statut</th>
                    <th scope="col">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {siege.invitations.map((i) => (
                    <tr key={i.id}>
                      <td>{i.email}</td>
                      <td>
                        {LIBELLES_ROLE_SIEGE[i.roleGlobal]}
                        {i.region ? ` · ${i.region}` : ''}
                      </td>
                      <td>{date(i.expireLe)}</td>
                      <td>
                        <Pastille variante={STATUT[i.statut]?.variante ?? 'neutre'}>
                          {STATUT[i.statut]?.texte ?? i.statut}
                        </Pastille>
                      </td>
                      <td>
                        {i.statut === 'ENVOYEE' || i.statut === 'EXPIREE' ? (
                          <BoutonsSiege type="invitation" id={i.id} />
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}
    </>
  );
}
