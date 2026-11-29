import Link from 'next/link';
import { gerantsDuCentre, lireTri, listerCentresFiltres } from '@/lib/acces/liste-centres';
import { exigerDroit } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import styles from '../coquille.module.css';
import {
  ChampsFiltresColonnes,
  ChampsTriCaches,
  EnteteTri,
  lireFiltresColonnes,
} from './tri-filtres';

export const metadata = { title: 'Centres · Idéal Audition Qualité' };

type Params = Promise<Record<string, string | string[] | undefined>>;
const un = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function PageCentres({ searchParams }: { searchParams: Params }) {
  const acteur = await exigerDroit('FICHE_CENTRE');
  const p = await searchParams;
  const type =
    un(p.type) === 'FRANCHISE' || un(p.type) === 'SUCCURSALE'
      ? (un(p.type) as 'FRANCHISE' | 'SUCCURSALE')
      : undefined;
  const filtres = {
    ...lireFiltresColonnes(p),
    type,
    regionId: un(p.region),
    societeId: un(p.societe),
  };
  const tri = lireTri(un(p.tri), un(p.sens));

  const db = getDb();
  const [centres, regions, societes] = await Promise.all([
    listerCentresFiltres(db, acteur, 'FICHE_CENTRE', filtres, tri),
    db.region.findMany({ orderBy: { nom: 'asc' } }),
    db.societe.findMany({ orderBy: { nom: 'asc' } }),
  ]);

  return (
    <>
      <header className={styles.entetePage}>
        <h1>Centres</h1>
        <span className={styles.sousTitre}>
          {centres.length} centre{centres.length > 1 ? 's' : ''} dans votre périmètre
        </span>
      </header>
      <form method="get" className={styles.filtres} role="search">
        <ChampsFiltresColonnes valeurs={filtres} />
        <ChampsTriCaches tri={tri} />
        <label className={styles.champ}>
          Type
          <select name="type" defaultValue={type ?? ''}>
            <option value="">Tous</option>
            <option value="FRANCHISE">Franchise</option>
            <option value="SUCCURSALE">Succursale</option>
          </select>
        </label>
        <label className={styles.champ}>
          Région
          <select name="region" defaultValue={filtres.regionId ?? ''}>
            <option value="">Toutes</option>
            {regions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nom}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.champ}>
          Société
          <select name="societe" defaultValue={filtres.societeId ?? ''}>
            <option value="">Toutes</option>
            {societes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nom}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={styles.bouton}>
          Filtrer
        </button>
      </form>
      <table className={styles.tableau}>
        <thead>
          <tr>
            <EnteteTri colonne="nom" libelle="Centre" tri={tri} params={p} chemin="/centres" />
            <EnteteTri
              colonne="departement"
              libelle="Département"
              tri={tri}
              params={p}
              chemin="/centres"
            />
            <EnteteTri colonne="ville" libelle="Ville" tri={tri} params={p} chemin="/centres" />
            <EnteteTri colonne="gerant" libelle="Gérant" tri={tri} params={p} chemin="/centres" />
            <th>Région</th>
            <th>Société</th>
            <th>Type</th>
          </tr>
        </thead>
        <tbody>
          {centres.map((c) => (
            <tr key={c.id}>
              <td>
                <Link href={`/centres/${c.id}`}>{c.nom}</Link>
              </td>
              <td>{c.departement}</td>
              <td>{c.ville}</td>
              <td>{gerantsDuCentre(c) || '—'}</td>
              <td>{c.region.nom}</td>
              <td>{c.societe.nom}</td>
              <td>
                <span className={styles.pastille}>
                  {c.type === 'FRANCHISE' ? 'Franchise' : 'Succursale'}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {centres.length === 0 ? (
        <p className={styles.note}>Aucun centre ne correspond à ces filtres.</p>
      ) : null}
    </>
  );
}
