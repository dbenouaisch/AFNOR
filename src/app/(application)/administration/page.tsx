import Link from 'next/link';
import { exigerDroit } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import { seuilsDepuisParametres } from '@/lib/referentiel/bareme';
import styles from '../coquille.module.css';
import { basculerCentre, lancerEvaluation } from './actions';
import {
  FormulaireCentre,
  FormulaireRegion,
  FormulaireSeuils,
  FormulaireSociete,
} from './formulaires';

export const metadata = { title: 'Administration · Idéal Audition Qualité' };

export default async function PageAdministration() {
  await exigerDroit('ADMINISTRATION_ECRIRE');
  const db = getDb();
  const [societes, regions, centres, parametres] = await Promise.all([
    db.societe.findMany({ orderBy: { nom: 'asc' } }),
    db.region.findMany({ orderBy: { nom: 'asc' } }),
    db.centre.findMany({
      orderBy: { nom: 'asc' },
      include: { societe: { select: { nom: true } } },
    }),
    db.parametre.findMany(),
  ]);
  const seuils = seuilsDepuisParametres(parametres);
  return (
    <>
      <header className={styles.entetePage}>
        <h1>Administration</h1>
        <span className={styles.sousTitre}>
          Réseau, référentiel et seuils. Chaque changement est journalisé.
        </span>
      </header>
      <p>
        <Link href="/administration/journal">Consulter le journal d’activité</Link>
      </p>
      <h2>Évaluation des règles</h2>
      <form action={lancerEvaluation}>
        <button type="submit" className={styles.boutonSecondaire}>
          Lancer l’évaluation maintenant
        </button>
        <span className={styles.sousTitre}>
          {' '}
          Rejouable sans risque ; l’évaluation tourne aussi chaque nuit.
        </span>
      </form>
      <h2>Seuils des statuts</h2>
      <FormulaireSeuils {...seuils} />
      <h2>Sociétés et régions</h2>
      <FormulaireSociete />
      <FormulaireRegion />
      <h2>Centres</h2>
      <FormulaireCentre societes={societes} regions={regions} />
      <table className={styles.tableau}>
        <thead>
          <tr>
            <th>Centre</th>
            <th>Société</th>
            <th>État</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {centres.map((c) => (
            <tr key={c.id}>
              <td>{c.nom}</td>
              <td>{c.societe.nom}</td>
              <td>
                <span className={styles.pastille}>{c.actif ? 'Actif' : 'Désactivé'}</span>
              </td>
              <td>
                <form action={basculerCentre}>
                  <input type="hidden" name="centreId" value={c.id} />
                  <input type="hidden" name="actif" value={String(!c.actif)} />
                  <button type="submit" className={styles.boutonSecondaire}>
                    {c.actif ? 'Désactiver' : 'Réactiver'}
                  </button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
