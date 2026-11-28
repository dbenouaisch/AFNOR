import Link from 'next/link';
import { exigerDroit } from '@/lib/acces/garde';
import {
  BarreScore,
  CourbeScores,
  PastilleStatut,
  TexteTendance,
  formaterPct,
} from '@/components/scores';
import { getDb } from '@/lib/db';
import { syntheseReseau } from '@/lib/scores/lecture';
import { dateFr } from '@/lib/scores/libelles';
import { statutDuScore } from '@/lib/referentiel/bareme';
import styles from '../coquille.module.css';

export const metadata = { title: 'Cockpit réseau · Idéal Audition Qualité' };

const FILTRES = [
  { valeur: undefined, libelle: 'Tout' },
  { valeur: 'FRANCHISE', libelle: 'Franchises' },
  { valeur: 'SUCCURSALE', libelle: 'Succursales' },
] as const;

export default async function PageReseau({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const acteur = await exigerDroit('COCKPIT_RESEAU');
  const { type } = await searchParams;
  const filtre = type === 'FRANCHISE' || type === 'SUCCURSALE' ? type : undefined;
  const r = await syntheseReseau(getDb(), acteur, filtre);
  const statutGlobal =
    r.conformiteGlobalePct === null ? null : statutDuScore(r.conformiteGlobalePct, r.seuils);
  return (
    <>
      <header className={styles.entetePage}>
        <h1>Cockpit réseau</h1>
        <span className={styles.sousTitre}>
          {r.nbCentres} centre{r.nbCentres > 1 ? 's' : ''} dans votre périmètre
          {r.jour ? ` · données au ${dateFr(r.jour)}` : ''}
        </span>
      </header>
      <nav aria-label="Périmètre" className={styles.filtres}>
        {FILTRES.map((f) => (
          <Link
            key={f.libelle}
            href={f.valeur ? `/reseau?type=${f.valeur}` : '/reseau'}
            aria-current={f.valeur === filtre ? 'page' : undefined}
            className={f.valeur === filtre ? styles.bouton : styles.boutonSecondaire}
          >
            {f.libelle}
          </Link>
        ))}
      </nav>
      {r.jour === null ? (
        <p className={styles.note}>
          Pas encore de score : il apparaît dès que des données sont évaluées.
        </p>
      ) : (
        <>
          <section aria-label="Indicateurs" className={styles.cartes}>
            <div className={styles.carte}>
              <small>Conformité globale</small>
              <strong style={{ fontSize: 32 }}>{formaterPct(r.conformiteGlobalePct)}</strong>
              <PastilleStatut statut={statutGlobal} />
            </div>
            <div className={styles.carte}>
              <small>Centres à prioriser</small>
              <strong style={{ fontSize: 32 }}>
                {r.enEcartMajeur}/{r.nbCentres}
              </strong>
              <span>score sous {r.seuils.aPrioriser} %</span>
            </div>
            <div className={styles.carte}>
              <small>Centres en attente de données</small>
              <strong style={{ fontSize: 32 }}>{r.suspendus}</strong>
              <span>score suspendu pour au moins une règle</span>
            </div>
          </section>
          <h2>Score moyen sur 6 mois</h2>
          <CourbeScores
            points={r.courbe}
            objectif={r.seuils.bienParti}
            titre="Score moyen du réseau"
          />
          <h2>Conformité par engagement</h2>
          <table className={styles.tableau}>
            <thead>
              <tr>
                <th>Engagement</th>
                <th>Franchises</th>
                <th>Succursales</th>
              </tr>
            </thead>
            <tbody>
              {r.parEngagement.map((e) => (
                <tr key={e.engagementId}>
                  <td>{e.libelle}</td>
                  <td>{formaterPct(e.franchisesPct)}</td>
                  <td>{formaterPct(e.succursalesPct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h2>Centres prioritaires</h2>
          <table className={styles.tableau}>
            <thead>
              <tr>
                <th>Centre</th>
                <th>Score</th>
                <th>Écart principal</th>
                <th>Tendance</th>
              </tr>
            </thead>
            <tbody>
              {r.prioritaires.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link href={`/centres/${c.id}`}>{c.nom}</Link>
                    <br />
                    <small>{c.ville}</small>
                  </td>
                  <td>
                    {formaterPct(c.scorePct)} <PastilleStatut statut={c.statut} />
                    <BarreScore
                      valeurPct={c.scorePct}
                      statut={c.statut}
                      libelle={`Score de ${c.nom}`}
                    />
                  </td>
                  <td>
                    {c.ecartPrincipal
                      ? `${c.ecartPrincipal.libelle} (${formaterPct(c.ecartPrincipal.scorePct)})`
                      : '—'}
                  </td>
                  <td>
                    <TexteTendance tendance={c.tendance} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={styles.note}>
            Le score est la moyenne des engagements mesurés par une règle automatique. Les actions
            en retard et les dossiers contrôlés arrivent avec les lots suivants.
          </p>
        </>
      )}
    </>
  );
}
