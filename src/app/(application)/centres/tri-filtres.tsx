import Link from 'next/link';
import type { ColonneTri, FiltresCentres, TriCentres } from '@/lib/acces/liste-centres';
import styles from '../coquille.module.css';

export type ParamsUrl = Record<string, string | string[] | undefined>;

export const premier = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Filtres par colonne communs aux listes de centres : nom, département, ville, gérant. */
export function ChampsFiltresColonnes({ valeurs }: { valeurs: FiltresCentres }) {
  return (
    <>
      <label className={styles.champ}>
        Nom
        <input name="nom" defaultValue={valeurs.nom} />
      </label>
      <label className={styles.champ}>
        Département
        <input name="departement" defaultValue={valeurs.departement} inputMode="numeric" size={4} />
      </label>
      <label className={styles.champ}>
        Ville
        <input name="ville" defaultValue={valeurs.ville} />
      </label>
      <label className={styles.champ}>
        Gérant
        <input name="gerant" defaultValue={valeurs.gerant} placeholder="Prénom, nom ou e-mail" />
      </label>
    </>
  );
}

export function lireFiltresColonnes(p: ParamsUrl): FiltresCentres {
  return {
    nom: premier(p.nom),
    departement: premier(p.departement),
    ville: premier(p.ville),
    gerant: premier(p.gerant),
  };
}

/** En-tête de colonne triable : un lien qui garde les filtres et inverse le sens au second clic. */
export function EnteteTri({
  colonne,
  libelle,
  tri,
  params,
  chemin,
}: {
  colonne: ColonneTri;
  libelle: string;
  tri: TriCentres;
  params: ParamsUrl;
  chemin: string;
}) {
  const actif = tri.colonne === colonne;
  const sens = actif && tri.sens === 'asc' ? 'desc' : 'asc';
  const q = new URLSearchParams();
  for (const [cle, v] of Object.entries(params)) {
    const valeur = premier(v);
    if (valeur && cle !== 'tri' && cle !== 'sens') q.set(cle, valeur);
  }
  q.set('tri', colonne);
  q.set('sens', sens);
  return (
    <th scope="col" aria-sort={actif ? (tri.sens === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <Link href={`${chemin}?${q.toString()}`}>
        {libelle}
        {actif ? (tri.sens === 'asc' ? ' ▲' : ' ▼') : ''}
      </Link>
    </th>
  );
}

/** Garde le tri en cours quand on valide le formulaire de filtres. */
export function ChampsTriCaches({ tri }: { tri: TriCentres }) {
  return (
    <>
      <input type="hidden" name="tri" value={tri.colonne} />
      <input type="hidden" name="sens" value={tri.sens} />
    </>
  );
}
