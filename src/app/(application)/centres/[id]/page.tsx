import Link from 'next/link';
import { notFound } from 'next/navigation';
import { trouverCentre } from '@/lib/acces/centres';
import { exigerSession } from '@/lib/acces/garde';
import {
  BarreScore,
  CourbeScores,
  PastilleStatut,
  TexteTendance,
  formaterPct,
} from '@/components/scores';
import { getDb } from '@/lib/db';
import { peut } from '@/lib/droits';
import { LIBELLES_STATUT, seuilsDepuisParametres } from '@/lib/referentiel/bareme';
import { syntheseCentre } from '@/lib/scores/lecture';
import { dateFr, libelleSources } from '@/lib/scores/libelles';
import styles from '../../coquille.module.css';
import fiche from './fiche.module.css';
import { ParcoursCertification } from './parcours-certification';

export const metadata = { title: 'Centre · Idéal Audition Qualité' };

// Vue centre (écran 4) pour le centre et fiche centre (écran 2) pour le siège : même page, droits différents.
// Un centre interdit ou inconnu donne un 404. Le score n'est lu que si l'acteur a le droit de le voir.
export default async function PageCentre({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const acteur = await exigerSession();
  const db = getDb();
  // Fiche (siège) ou vue centre (centre) : le premier droit qui donne accès à ce centre suffit.
  const centre =
    (await trouverCentre(db, acteur, 'FICHE_CENTRE', id)) ??
    (await trouverCentre(db, acteur, 'VUE_CENTRE', id));
  if (!centre) notFound();
  const voirScore = peut(acteur, 'SCORE_CENTRE', {
    centre: { id: centre.id, regionId: centre.regionId, type: centre.type },
  });
  const synthese = voirScore ? await syntheseCentre(db, centre.id) : null;
  const bareme = seuilsDepuisParametres(await db.parametre.findMany());
  return (
    <>
      <header className={styles.entetePage}>
        <h1>{centre.nom}</h1>
        <span className={styles.sousTitre}>
          {centre.ville} · {centre.type === 'FRANCHISE' ? 'Franchise' : 'Succursale'}
          {synthese?.jour ? ` · données au ${dateFr(synthese.jour)}` : ''}
        </span>
      </header>
      <p>
        <Link href={`/centres/${centre.id}/documents`} className={fiche.lienDocuments}>
          <span aria-hidden="true">📎</span> Preuves et documents
        </Link>
      </p>
      <ParcoursCertification
        acteur={acteur}
        centre={{ id: centre.id, regionId: centre.regionId, type: centre.type }}
      />
      {!voirScore ? (
        <p className={styles.note}>
          Votre vue est limitée aux tâches qui vous sont assignées. Elles arrivent avec une
          prochaine version.
        </p>
      ) : !synthese || synthese.scorePct === null ? (
        <p className={styles.note}>
          Pas encore de score pour ce centre : il apparaît dès que des données sont reçues.
        </p>
      ) : (
        <>
          <section aria-label="Résumé" className={styles.cartes}>
            <div className={styles.carte}>
              <small>Score global</small>
              <strong>{formaterPct(synthese.scorePct)}</strong>
              <PastilleStatut statut={synthese.statut} />
              <TexteTendance tendance={synthese.tendance} />
            </div>
            <div className={styles.carte}>
              <small>Engagements mesurés</small>
              <strong>
                {synthese.enBonneVoie}/{synthese.engagementsMesures}
              </strong>
              <span>
                en bonne voie ({LIBELLES_STATUT.BIEN_PARTI.toLowerCase()} : {bareme.bienParti} % et
                plus)
              </span>
            </div>
          </section>
          <h2>Évolution sur 6 mois</h2>
          <div className={styles.carte}>
            <CourbeScores
              points={synthese.courbe}
              objectif={bareme.bienParti}
              titre={`Score global de ${centre.nom}`}
            />
          </div>
          <h2>Les 8 critères de la norme</h2>
          {synthese.criteres.map((c) => (
            <details
              key={c.code}
              className={fiche.critere}
              open={c.engagements.some((e) => e.statut === 'A_PRIORISER')}
            >
              <summary>
                <strong>{c.libelle}</strong>
                <span className={fiche.compte}>
                  {c.engagements.length} engagement{c.engagements.length > 1 ? 's' : ''}
                </span>
              </summary>
              <table>
                <thead>
                  <tr>
                    <th>Engagement</th>
                    <th>Source</th>
                    <th>Score</th>
                    <th>Statut</th>
                  </tr>
                </thead>
                <tbody>
                  {c.engagements.map((e) => (
                    <tr key={e.engagementId}>
                      <td>{e.libelle}</td>
                      <td>{e.nbRegles > 0 ? libelleSources(e.sources) : '—'}</td>
                      <td>
                        {formaterPct(e.scorePct)}
                        <BarreScore
                          valeurPct={e.scorePct}
                          statut={e.statut}
                          libelle={`Score : ${e.libelle}`}
                        />
                      </td>
                      <td>
                        <PastilleStatut statut={e.statut} />
                        {e.nbSuspendues > 0
                          ? ` (${e.nbSuspendues} règle${e.nbSuspendues > 1 ? 's' : ''} en attente de données)`
                          : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          ))}
          <p className={styles.note}>
            Un engagement « pas encore mesuré » n’a pas encore de règle automatique : il n’entre pas
            dans le score. Le score global est la moyenne des engagements mesurés (formule à
            valider).
          </p>
        </>
      )}
    </>
  );
}
