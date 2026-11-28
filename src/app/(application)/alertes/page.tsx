import { exigerDroit } from '@/lib/acces/garde';
import { clauseCentres } from '@/lib/acces/perimetre';
import { LIBELLE_NIVEAU } from '@/lib/alertes/regles';
import { teinteScore } from '@/lib/alertes/regles';
import { heatmapCentres, listerAlertesOuvertes } from '@/lib/alertes/service';
import { getDb } from '@/lib/db';
import { perimetre } from '@/lib/droits';
import { Pastille, type VariantePastille } from '@/ui/pastille';
import styles from '../coquille.module.css';
import carte from './heatmap.module.css';

export const metadata = { title: 'Alertes · Idéal Audition Qualité' };

const VARIANTE: Record<string, VariantePastille> = {
  INFORMATION: 'info',
  ALERTE: 'attention',
  ESCALADE: 'danger',
  RELANCE_TECHNIQUE: 'neutre',
};

export default async function PageAlertes() {
  const acteur = await exigerDroit('CONTROLE_CONTINU_LIRE');
  const db = getDb();
  const centres = await db.centre.findMany({
    where: clauseCentres(perimetre(acteur, 'CONTROLE_CONTINU_LIRE')),
    select: { id: true },
  });
  const alertes = await listerAlertesOuvertes(
    db,
    centres.map((c) => c.id),
  );
  const heatmap = await heatmapCentres(
    db,
    centres.map((c) => c.id),
  );
  const date = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'UTC' });
  return (
    <>
      <header className={styles.entetePage}>
        <h1>Alertes du contrôle continu</h1>
        <span className={styles.sousTitre}>
          Information sous 90 %, alerte sous 80 % pendant 2 semaines, escalade sous 70 % pendant 4
          semaines ; relance technique quand un export manque.
        </span>
      </header>
      {alertes.length === 0 ? (
        <p className={styles.note}>Aucune alerte ouverte.</p>
      ) : (
        <table className={styles.tableau}>
          <caption className="sr-only">Alertes ouvertes</caption>
          <thead>
            <tr>
              <th scope="col">Depuis</th>
              <th scope="col">Centre</th>
              <th scope="col">Exigence</th>
              <th scope="col">Niveau</th>
              <th scope="col">Prochaine action</th>
            </tr>
          </thead>
          <tbody>
            {alertes.map((a) => (
              <tr key={a.id}>
                <td>{date(a.ouverteLe)}</td>
                <td>{a.centre.nom}</td>
                <td>{a.engagement?.libelle ?? 'Export manquant'}</td>
                <td>
                  <Pastille variante={VARIANTE[a.niveau] ?? 'neutre'}>
                    {LIBELLE_NIVEAU[a.niveau]}
                  </Pastille>
                </td>
                <td>
                  {a.prochaineAction ??
                    (a.niveau === 'ESCALADE' ? 'Planifier un audit ciblé sous 30 jours' : '')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <h2 className={carte.titre}>Évolution sur 12 semaines</h2>
      <p className={styles.note}>
        Score global moyen de chaque centre par semaine, les plus bas en premier. Le chiffre est
        toujours affiché : la couleur ne porte pas seule l’information.
      </p>
      {heatmap.length === 0 ? (
        <p className={styles.note}>Aucun centre dans votre périmètre.</p>
      ) : (
        <div className={carte.defilement}>
          <table className={carte.grille}>
            <caption className="sr-only">Score global hebdomadaire des centres</caption>
            <thead>
              <tr>
                <th scope="col">Centre</th>
                {heatmap[0]!.semaines.map((_, i, l) => (
                  <th scope="col" key={i}>
                    {i === l.length - 1 ? 'Cette sem.' : `−${l.length - 1 - i} sem.`}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {heatmap.map((l) => (
                <tr key={l.centreId}>
                  <th scope="row">{l.centre}</th>
                  {l.semaines.map((v, i) => (
                    <td key={i} className={carte[teinteScore(v)]}>
                      {v === null ? '–' : Math.round(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
