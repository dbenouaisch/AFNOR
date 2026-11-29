import Link from 'next/link';
import { exigerDroit } from '@/lib/acces/garde';
import { gerantsDuCentre, lireTri, listerCentresFiltres } from '@/lib/acces/liste-centres';
import { getDb } from '@/lib/db';
import {
  ChampsFiltresColonnes,
  ChampsTriCaches,
  EnteteTri,
  lireFiltresColonnes,
  type ParamsUrl,
  premier,
} from '../centres/tri-filtres';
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

export default async function PageAdministration({
  searchParams,
}: {
  searchParams: Promise<ParamsUrl>;
}) {
  const acteur = await exigerDroit('ADMINISTRATION_ECRIRE');
  const p = await searchParams;
  const filtres = { ...lireFiltresColonnes(p), inclureInactifs: true };
  const tri = lireTri(premier(p.tri), premier(p.sens));
  const db = getDb();
  const [societes, regions, centres, parametres] = await Promise.all([
    db.societe.findMany({ orderBy: { nom: 'asc' } }),
    db.region.findMany({ orderBy: { nom: 'asc' } }),
    listerCentresFiltres(db, acteur, 'ADMINISTRATION_ECRIRE', filtres, tri),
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
      <form method="get" className={styles.filtres} role="search" aria-label="Filtrer les centres">
        <ChampsFiltresColonnes valeurs={filtres} />
        <ChampsTriCaches tri={tri} />
        <button type="submit" className={styles.bouton}>
          Filtrer
        </button>
        <Link href="/administration">Réinitialiser</Link>
      </form>
      <p className={styles.sousTitre}>
        {centres.length} centre{centres.length > 1 ? 's' : ''}
      </p>
      <table className={styles.tableau}>
        <thead>
          <tr>
            <EnteteTri
              colonne="nom"
              libelle="Centre"
              tri={tri}
              params={p}
              chemin="/administration"
            />
            <EnteteTri
              colonne="departement"
              libelle="Département"
              tri={tri}
              params={p}
              chemin="/administration"
            />
            <EnteteTri
              colonne="ville"
              libelle="Ville"
              tri={tri}
              params={p}
              chemin="/administration"
            />
            <EnteteTri
              colonne="gerant"
              libelle="Gérant"
              tri={tri}
              params={p}
              chemin="/administration"
            />
            <th>Société</th>
            <th>État</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {centres.map((c) => (
            <tr key={c.id}>
              <td>{c.nom}</td>
              <td>{c.departement}</td>
              <td>{c.ville}</td>
              <td>{gerantsDuCentre(c) || '—'}</td>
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
