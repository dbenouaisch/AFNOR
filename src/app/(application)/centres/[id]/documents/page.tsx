import Link from 'next/link';
import { notFound } from 'next/navigation';
import { trouverCentre } from '@/lib/acces/centres';
import { exigerSession } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import { aRenouveler } from '@/lib/documents/statuts';
import { journalOuvertures, listerDocuments } from '@/lib/documents/service';
import { peut } from '@/lib/droits';
import styles from '../../../coquille.module.css';
import { BoutonEnvoyer, BoutonsValidation } from './actions-ligne';
import { DepotFichiers } from './depot';

export const metadata = { title: 'Preuves et documents · Idéal Audition Qualité' };

const STATUTS = {
  BROUILLON: 'Brouillon',
  A_VALIDER: 'À valider',
  VALIDE: 'Validé',
  REFUSE: 'Refusé',
} as const;
const VISIBILITES = {
  CENTRE: 'Centre seulement',
  RESEAU_QUALITE: 'Réseau qualité',
  PRIVE_QUALITE: 'Privé qualité',
} as const;
const CONTEXTES = {
  ESPACE_CENTRE: 'Espace du centre',
  ENVOYE_SIEGE: 'Envoyé au siège',
  PENDANT_AUDIT: 'Pendant un audit',
} as const;

const taille = (o: number) =>
  o < 1024 * 1024
    ? `${Math.max(1, Math.round(o / 1024))} Ko`
    : `${(o / 1024 / 1024).toFixed(1)} Mo`;
const date = (d: Date) => d.toLocaleDateString('fr-FR');

export default async function PageDocuments({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const acteur = await exigerSession();
  const db = getDb();
  // Équipe du centre, qualité et contrôleurs d'un côté ; collaborateur (ses dépôts) de l'autre : même page.
  const centre =
    (await trouverCentre(db, acteur, 'FICHIERS_RESEAU_LIRE', id)) ??
    (await trouverCentre(db, acteur, 'VUE_CENTRE', id));
  if (!centre) notFound();

  const ref = { id: centre.id, regionId: centre.regionId, type: centre.type };
  const cible = { centre: ref, assigneAActeur: false };
  const peutDeposer = peut(acteur, 'FICHIER_DEPOSER', cible);
  const peutEnvoyer = peut(acteur, 'FICHIER_ENVOYER_SIEGE', cible);
  const peutValider = peut(acteur, 'PREUVE_VALIDER', cible);
  const qualite =
    acteur.roleGlobal === 'SIEGE_QUALITE' ||
    acteur.roleGlobal === 'REFERENT_QUALITE' ||
    acteur.roleGlobal === 'ADMIN';

  const [documents, journal, engagements] = await Promise.all([
    listerDocuments(db, acteur, ref),
    journalOuvertures(db, acteur, centre.id),
    db.engagement.findMany({
      orderBy: [{ critere: { ordre: 'asc' } }, { ordre: 'asc' }],
      select: { id: true, libelle: true, critere: { select: { libelle: true } } },
    }),
  ]);
  const options = engagements.map((e) => ({
    id: e.id,
    libelle: `${e.critere.libelle} · ${e.libelle}`,
  }));

  return (
    <>
      <header className={styles.entetePage}>
        <h1>Preuves et documents</h1>
        <span className={styles.sousTitre}>
          {centre.nom} · <Link href={`/centres/${centre.id}`}>Retour au centre</Link>
        </span>
      </header>

      <section aria-label="Règles de visibilité" className={styles.formulaire}>
        <span>
          <span className={styles.pastille}>Centre seulement</span> visible de l’équipe du centre.
        </span>
        <span>
          <span className={styles.pastille}>Réseau qualité</span> après « Envoyer au siège » :
          qualité, contrôleurs, directeur régional (succursales de sa région).
        </span>
        <span>
          <span className={styles.pastille}>Privé qualité</span> réservé à la qualité, jamais
          visible du centre.
        </span>
      </section>

      {peutDeposer ? (
        <DepotFichiers centreId={centre.id} engagements={options} peutChoisirPrive={qualite} />
      ) : null}

      <h2>Fichiers</h2>
      {documents.length === 0 ? (
        <p className={styles.note}>Aucun document pour l’instant.</p>
      ) : null}
      <table className={styles.tableau}>
        <thead>
          <tr>
            <th>Document</th>
            <th>Version</th>
            <th>Visibilité</th>
            <th>Statut</th>
            <th>Déposé le</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {documents.map((d) => {
            const v = d.versions[0]!;
            const renouveler = d.statut !== 'REFUSE' && aRenouveler(d.echeance);
            return (
              <tr key={d.id}>
                <td>
                  <strong>{d.titre}</strong>
                  <br />
                  <span className={styles.sousTitre}>
                    {v.nomFichier} · {taille(v.tailleOctets)}
                    {d.engagement ? ` · ${d.engagement.libelle}` : ''}
                  </span>
                  {d.echeance ? (
                    <>
                      <br />
                      <span className={styles.sousTitre}>Échéance : {date(d.echeance)}</span>
                    </>
                  ) : null}
                  {d.statut === 'REFUSE' && d.motifRefus ? (
                    <>
                      <br />
                      <span className={styles.erreur}>Refusé : {d.motifRefus}</span>
                    </>
                  ) : null}
                </td>
                <td>v{v.numero}</td>
                <td>
                  <span className={styles.pastille}>{VISIBILITES[d.visibilite]}</span>
                </td>
                <td>
                  <span className={styles.pastille}>{STATUTS[d.statut]}</span>
                  {renouveler ? (
                    <>
                      {' '}
                      <span className={styles.pastille}>À renouveler</span>
                    </>
                  ) : null}
                </td>
                <td>{date(v.deposeLe)}</td>
                <td>
                  <div className={styles.ligneAction}>
                    <a
                      href={`/api/documents/${d.id}/view`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Voir
                    </a>
                    <a href={`/api/documents/${d.id}/download`}>Télécharger</a>
                  </div>
                  {peutEnvoyer && d.statut === 'BROUILLON' && d.visibilite === 'CENTRE' ? (
                    <BoutonEnvoyer centreId={centre.id} documentId={d.id} />
                  ) : null}
                  {peutValider && d.statut === 'A_VALIDER' ? (
                    <BoutonsValidation centreId={centre.id} documentId={d.id} />
                  ) : null}
                  {peutDeposer && d.statut !== 'A_VALIDER' ? (
                    <DepotFichiers centreId={centre.id} engagements={[]} documentId={d.id} />
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {journal.length > 0 ? (
        <>
          <h2>Qui a ouvert quoi</h2>
          <table className={styles.tableau}>
            <thead>
              <tr>
                <th>Quand</th>
                <th>Qui</th>
                <th>Document</th>
                <th>Action</th>
                <th>Contexte</th>
              </tr>
            </thead>
            <tbody>
              {journal.map((l) => (
                <tr key={l.id}>
                  <td>{l.le.toLocaleString('fr-FR')}</td>
                  <td>
                    {l.utilisateur.prenom} {l.utilisateur.nom}
                  </td>
                  <td>
                    {l.document.titre} (v{l.version.numero})
                  </td>
                  <td>{l.action === 'VOIR' ? 'Vu' : 'Téléchargé'}</td>
                  <td>{CONTEXTES[l.contexte]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
    </>
  );
}
