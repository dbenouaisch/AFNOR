import { exigerDroit } from '@/lib/acces/garde';
import { clauseCentres } from '@/lib/acces/perimetre';
import { LIBELLE_NIVEAU } from '@/lib/alertes/regles';
import { listerAlertesOuvertes } from '@/lib/alertes/service';
import { getDb } from '@/lib/db';
import { perimetre } from '@/lib/droits';
import { Pastille, type VariantePastille } from '@/ui/pastille';
import styles from '../coquille.module.css';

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
    </>
  );
}
