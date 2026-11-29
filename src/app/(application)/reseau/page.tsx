import Link from 'next/link';
import { exigerDroit } from '@/lib/acces/garde';
import {
  AnneauCentre,
  Anneau,
  BarresEngagements,
  COULEURS_REPARTITION,
  CourbeEvolution,
  JaugeScore,
} from '@/components/accueil';
import { TexteTendance, formaterPct } from '@/components/scores';
import { getDb } from '@/lib/db';
import { syntheseReseau } from '@/lib/scores/lecture';
import { accueilReseau, evolutionDepuisCourbe } from '@/lib/scores/accueil';
import { dateFr } from '@/lib/scores/libelles';
import { statutDuScore } from '@/lib/referentiel/bareme';
import styles from './reseau.module.css';

export const metadata = { title: 'Cockpit réseau · Idéal Audition Qualité' };

const FILTRES = [
  { valeur: undefined, libelle: 'Tout le réseau' },
  { valeur: 'FRANCHISE', libelle: 'Franchises' },
  { valeur: 'SUCCURSALE', libelle: 'Succursales' },
] as const;

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;
const points = (n: number) =>
  `${Math.abs(n).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} point${Math.abs(n) >= 2 ? 's' : ''}`;
const dateCourte = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });

export default async function PageReseau({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const acteur = await exigerDroit('COCKPIT_RESEAU');
  const { type } = await searchParams;
  const filtre = type === 'FRANCHISE' || type === 'SUCCURSALE' ? type : undefined;
  const db = getDb();
  const [r, accueil] = await Promise.all([
    syntheseReseau(db, acteur, filtre),
    accueilReseau(db, acteur, filtre),
  ]);
  const global = r.conformiteGlobalePct;
  const statutGlobal = global === null ? null : statutDuScore(global, r.seuils);
  const objectif = r.seuils.bienParti;
  const evolution = evolutionDepuisCourbe(r.courbe);
  const cartes = r.prioritaires;
  const rep = r.repartition;

  return (
    <>
      <section className={styles.hero} aria-labelledby="titre-accueil">
        <div className={styles.heroTexte}>
          <span className={styles.surtitre}>
            Cockpit réseau · {pluriel(r.nbCentres, 'centre')}
            {r.jour ? ` · données au ${dateFr(r.jour)}` : ''}
          </span>
          <h1 id="titre-accueil">Le réseau est-il prêt pour la certification ?</h1>
          {global === null ? (
            <p className={styles.verdict}>
              Pas encore de score : il apparaît dès que des données sont évaluées.
            </p>
          ) : (
            <p className={styles.verdict}>
              {global >= objectif ? (
                <>
                  <strong>Oui.</strong> Le réseau est à <strong>{formaterPct(global)}</strong>,
                  au-dessus de l’objectif de {objectif} %.
                </>
              ) : (
                <>
                  <strong>Pas encore.</strong> Le réseau est à{' '}
                  <strong>{formaterPct(global)}</strong> : il manque{' '}
                  <strong>{points(objectif - global)}</strong> pour atteindre l’objectif de{' '}
                  {objectif} %.
                </>
              )}
            </p>
          )}
          <div className={styles.puces}>
            {evolution ? (
              <span
                className={`${styles.puceHero} ${evolution.deltaPoints >= 0 ? styles.hausse : styles.baisse}`}
              >
                {evolution.deltaPoints >= 0 ? '▲' : '▼'} {evolution.deltaPoints >= 0 ? '+' : '−'}
                {points(evolution.deltaPoints)} depuis le {dateCourte(evolution.depart.jour)}
              </span>
            ) : null}
            {r.suspendus > 0 ? (
              <span className={styles.puceHero}>
                ⏳ {pluriel(r.suspendus, 'centre')} en attente de données
              </span>
            ) : null}
          </div>
          <nav aria-label="Périmètre" className={styles.segment}>
            {FILTRES.map((f) => (
              <Link
                key={f.libelle}
                href={f.valeur ? `/reseau?type=${f.valeur}` : '/reseau'}
                aria-current={f.valeur === filtre ? 'page' : undefined}
              >
                {f.libelle}
              </Link>
            ))}
          </nav>
        </div>
        {global !== null ? (
          <div className={styles.heroJauge}>
            <JaugeScore valeur={global} objectif={objectif} statut={statutGlobal} />
          </div>
        ) : null}
      </section>

      {r.jour !== null ? (
        <>
          <section aria-label="Indicateurs clés" className={styles.kpis}>
            <div className={styles.kpi} style={{ ['--accent' as string]: 'var(--color-danger)' }}>
              <h2 className={styles.question}>Combien de centres faut-il prioriser ?</h2>
              <Anneau
                centre={`${rep.aPrioriser}`}
                sousTitre={`sur ${r.nbCentres}`}
                parts={[
                  {
                    libelle: `à prioriser (sous ${r.seuils.aPrioriser} %)`,
                    valeur: rep.aPrioriser,
                    couleur: COULEURS_REPARTITION.aPrioriser,
                  },
                  {
                    libelle: 'on s’y met',
                    valeur: rep.onYMet,
                    couleur: COULEURS_REPARTITION.onYMet,
                  },
                  {
                    libelle: `bien parti (dès ${r.seuils.bienParti} %)`,
                    valeur: rep.bienParti,
                    couleur: COULEURS_REPARTITION.bienParti,
                  },
                  ...(rep.nonMesures > 0
                    ? [
                        {
                          libelle: 'non mesurés',
                          valeur: rep.nonMesures,
                          couleur: COULEURS_REPARTITION.nonMesures,
                        },
                      ]
                    : []),
                ]}
              />
            </div>

            {accueil.actionsEnRetard ? (
              <Link
                href="/actions"
                className={styles.kpi}
                style={{
                  ['--accent' as string]:
                    accueil.actionsEnRetard.total > 0 ? 'var(--color-soft)' : 'var(--color-ok)',
                }}
              >
                <h2 className={styles.question}>Qu’est-ce qui est en retard ?</h2>
                <span className={styles.reponse}>
                  {accueil.actionsEnRetard.total}{' '}
                  <small>action{accueil.actionsEnRetard.total > 1 ? 's' : ''}</small>
                </span>
                <span className={styles.precision}>
                  {accueil.actionsEnRetard.total === 0
                    ? 'Rien en retard : toutes les échéances sont tenues.'
                    : `Échéance dépassée dans ${pluriel(accueil.actionsEnRetard.centres, 'centre')}.`}
                </span>
                <span className={styles.voir}>Voir les actions →</span>
              </Link>
            ) : null}

            {accueil.alertes ? (
              <Link
                href="/alertes"
                className={styles.kpi}
                style={{
                  ['--accent' as string]:
                    accueil.alertes.escalades > 0
                      ? 'var(--color-danger)'
                      : accueil.alertes.total > 0
                        ? 'var(--color-warn-bar)'
                        : 'var(--color-ok)',
                }}
              >
                <h2 className={styles.question}>Une dérive demande-t-elle une réaction ?</h2>
                <span className={styles.reponse}>
                  {accueil.alertes.total}{' '}
                  <small>
                    alerte{accueil.alertes.total > 1 ? 's' : ''} ouverte
                    {accueil.alertes.total > 1 ? 's' : ''}
                  </small>
                </span>
                <span className={styles.precision}>
                  {accueil.alertes.escalades > 0
                    ? `${pluriel(accueil.alertes.escalades, 'escalade')} à traiter en priorité.`
                    : accueil.alertes.total > 0
                      ? 'Aucune escalade : à surveiller.'
                      : 'Aucune dérive détectée.'}
                </span>
                <span className={styles.voir}>Voir les alertes →</span>
              </Link>
            ) : null}

            {accueil.prochainAudit !== undefined ? (
              <Link
                href={accueil.prochainAudit ? `/audits/${accueil.prochainAudit.id}` : '/audits'}
                className={styles.kpi}
              >
                <h2 className={styles.question}>Quel est le prochain audit ?</h2>
                {accueil.prochainAudit ? (
                  <>
                    <span className={styles.reponse}>{dateCourte(accueil.prochainAudit.date)}</span>
                    <span className={styles.precision}>
                      {accueil.prochainAudit.centreNom} ·{' '}
                      {accueil.prochainAudit.joursRestants === 0
                        ? 'aujourd’hui'
                        : `dans ${pluriel(accueil.prochainAudit.joursRestants, 'jour')}`}
                    </span>
                  </>
                ) : (
                  <>
                    <span className={styles.reponse}>Aucun</span>
                    <span className={styles.precision}>Aucun audit n’est planifié.</span>
                  </>
                )}
                <span className={styles.voir}>Voir le planning →</span>
              </Link>
            ) : null}
          </section>

          <section className={styles.section} aria-labelledby="t-evolution">
            <div className={styles.titreSection}>
              <h2 id="t-evolution">Le score progresse-t-il ?</h2>
              <span>Score moyen du réseau sur 6 mois, comparé à l’objectif.</span>
            </div>
            <div className={styles.panneau}>
              <CourbeEvolution
                points={r.courbe}
                objectif={objectif}
                titre="Score moyen du réseau"
              />
            </div>
          </section>

          <section className={styles.section} aria-labelledby="t-engagements">
            <div className={styles.titreSection}>
              <h2 id="t-engagements">Quels engagements tirent le score vers le bas ?</h2>
              <span>Du plus faible au plus solide, franchises et succursales côte à côte.</span>
            </div>
            <div className={styles.panneau}>
              <BarresEngagements
                objectif={objectif}
                lignes={[...r.parEngagement]
                  .sort(
                    (a, b) =>
                      Math.min(a.franchisesPct ?? 101, a.succursalesPct ?? 101) -
                      Math.min(b.franchisesPct ?? 101, b.succursalesPct ?? 101),
                  )
                  .map((e) => ({
                    id: e.engagementId,
                    libelle: e.libelle,
                    franchisesPct: e.franchisesPct,
                    succursalesPct: e.succursalesPct,
                  }))}
              />
            </div>
          </section>

          <section className={styles.section} aria-labelledby="t-centres">
            <div className={styles.titreSection}>
              <h2 id="t-centres">Où agir en premier ?</h2>
              <span>Les centres au score le plus bas, avec leur point faible principal.</span>
            </div>
            <ol className={styles.centres}>
              {cartes.map((c, i) => (
                <li key={c.id}>
                  <Link href={`/centres/${c.id}`} className={styles.centre}>
                    <div className={styles.centreTete}>
                      <AnneauCentre valeur={c.scorePct ?? 0} statut={c.statut} />
                      <div className={styles.centreNom}>
                        <strong>{c.nom}</strong>
                        <span>
                          {c.ville} · {c.type === 'FRANCHISE' ? 'Franchise' : 'Succursale'}
                        </span>
                      </div>
                      <span className={styles.rang}>#{i + 1}</span>
                    </div>
                    <p className={styles.ecart}>
                      {c.ecartPrincipal ? (
                        <>
                          Point faible : {c.ecartPrincipal.libelle}{' '}
                          <strong>({formaterPct(c.ecartPrincipal.scorePct)})</strong>
                        </>
                      ) : (
                        'Aucun écart principal identifié.'
                      )}
                    </p>
                    <TexteTendance tendance={c.tendance} />
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        </>
      ) : null}
    </>
  );
}
