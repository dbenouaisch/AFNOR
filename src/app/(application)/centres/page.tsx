import Link from 'next/link';
import { Anneau, COULEURS_REPARTITION } from '@/components/accueil';
import { formaterPct } from '@/components/scores';
import { exigerDroit } from '@/lib/acces/garde';
import { gerantsDuCentre, lireTri, listerCentresFiltres } from '@/lib/acces/liste-centres';
import { getDb } from '@/lib/db';
import { repartitionParStatut } from '@/lib/scores/accueil';
import { cartesCentres } from '@/lib/scores/lecture';
import styles from './centres.module.css';
import {
  ChampsFiltresColonnes,
  ChampsTriCaches,
  EnteteTri,
  lireFiltresColonnes,
} from './tri-filtres';

export const metadata = { title: 'Centres · Idéal Audition Qualité' };

type Params = Promise<Record<string, string | string[] | undefined>>;
const un = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;

const COULEUR_STATUT = {
  A_PRIORISER: 'var(--color-danger)',
  ON_Y_VA: 'var(--color-warn-bar)',
  BIEN_PARTI: 'var(--color-ok)',
} as const;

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
  const [centres, regions, societes, scores] = await Promise.all([
    listerCentresFiltres(db, acteur, 'FICHE_CENTRE', filtres, tri),
    db.region.findMany({ orderBy: { nom: 'asc' } }),
    db.societe.findMany({ orderBy: { nom: 'asc' } }),
    cartesCentres(db, acteur, 'FICHE_CENTRE'),
  ]);
  const carte = new Map(scores.cartes.map((c) => [c.id, c]));
  const rep = repartitionParStatut(
    centres.map((c) => ({ statut: carte.get(c.id)?.statut ?? null })),
  );
  const nbFranchises = centres.filter((c) => c.type === 'FRANCHISE').length;
  const nbSuccursales = centres.length - nbFranchises;
  const sansGerant = centres.filter((c) => c.affectations.length === 0);
  const filtre = Object.values({ ...filtres, inclureInactifs: undefined }).some(Boolean);

  return (
    <>
      <section className={styles.hero} aria-labelledby="titre-centres">
        <div className={styles.heroTexte}>
          <span className={styles.surtitre}>Annuaire du réseau</span>
          <h1 id="titre-centres">Où en sont vos centres ?</h1>
          <p className={styles.verdict}>
            <strong>{pluriel(centres.length, 'centre')}</strong>
            {filtre ? ' correspondent à votre recherche' : ' dans votre périmètre'} :{' '}
            {pluriel(nbFranchises, 'franchise')} et {pluriel(nbSuccursales, 'succursale')}.{' '}
            {rep.aPrioriser > 0 ? (
              <>
                <strong>{pluriel(rep.aPrioriser, 'centre')}</strong> à prioriser.
              </>
            ) : (
              'Aucun centre à prioriser.'
            )}
          </p>
        </div>
      </section>

      <section aria-label="Indicateurs" className={styles.kpis}>
        <div className={styles.kpi}>
          <h2 className={styles.question}>Dans quel état sont ces centres ?</h2>
          <Anneau
            centre={`${centres.length}`}
            sousTitre="centres"
            parts={[
              {
                libelle: 'à prioriser',
                valeur: rep.aPrioriser,
                couleur: COULEURS_REPARTITION.aPrioriser,
              },
              { libelle: 'on s’y met', valeur: rep.onYMet, couleur: COULEURS_REPARTITION.onYMet },
              {
                libelle: 'bien parti',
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
        <div className={styles.kpi}>
          <h2 className={styles.question}>Combien de franchises, combien de succursales ?</h2>
          <Anneau
            centre={`${centres.length}`}
            sousTitre="centres"
            parts={[
              { libelle: 'franchises', valeur: nbFranchises, couleur: 'var(--color-navy)' },
              { libelle: 'succursales', valeur: nbSuccursales, couleur: 'var(--color-orange)' },
            ]}
          />
        </div>
        <div
          className={styles.kpi}
          style={{
            ['--accent' as string]: sansGerant.length > 0 ? 'var(--color-soft)' : 'var(--color-ok)',
          }}
        >
          <h2 className={styles.question}>Y a-t-il des centres sans gérant ?</h2>
          <span className={styles.reponse}>
            {sansGerant.length} <small>centre{sansGerant.length > 1 ? 's' : ''}</small>
          </span>
          <span className={styles.precision}>
            {sansGerant.length === 0
              ? 'Chaque centre a un gérant rattaché.'
              : `Sans gérant rattaché : ${sansGerant
                  .slice(0, 3)
                  .map((c) => c.nom)
                  .join(', ')}${sansGerant.length > 3 ? '…' : ''}.`}
          </span>
        </div>
      </section>

      <form
        method="get"
        className={`${styles.panneau} ${styles.filtres}`}
        role="search"
        aria-label="Filtrer les centres"
      >
        <ChampsFiltresColonnes valeurs={filtres} />
        <label>
          Type
          <select name="type" defaultValue={type ?? ''}>
            <option value="">Tous</option>
            <option value="FRANCHISE">Franchise</option>
            <option value="SUCCURSALE">Succursale</option>
          </select>
        </label>
        <label>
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
        <label>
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
        <ChampsTriCaches tri={tri} />
        <div className={styles.actionsFiltres}>
          <button type="submit" className={styles.bouton}>
            Filtrer
          </button>
          {filtre ? <Link href="/centres">Réinitialiser</Link> : null}
        </div>
      </form>

      <div className={styles.zoneTableau}>
        <table className={styles.tableau}>
          <caption className="sr-only">Liste des centres</caption>
          <thead>
            <tr>
              <EnteteTri colonne="nom" libelle="Centre" tri={tri} params={p} chemin="/centres" />
              <EnteteTri
                colonne="departement"
                libelle="Dépt."
                tri={tri}
                params={p}
                chemin="/centres"
              />
              <EnteteTri colonne="ville" libelle="Ville" tri={tri} params={p} chemin="/centres" />
              <EnteteTri colonne="gerant" libelle="Gérant" tri={tri} params={p} chemin="/centres" />
              <th scope="col">Score</th>
              <th scope="col">Type</th>
            </tr>
          </thead>
          <tbody>
            {centres.map((c) => {
              const s = carte.get(c.id);
              const couleur = s?.statut ? COULEUR_STATUT[s.statut] : undefined;
              const gerants = gerantsDuCentre(c);
              return (
                <tr key={c.id}>
                  <td>
                    <Link href={`/centres/${c.id}`} className={styles.nomCentre}>
                      <span
                        className={styles.point}
                        style={{ ['--statut' as string]: couleur }}
                        aria-hidden="true"
                      />
                      {c.nom}
                    </Link>
                  </td>
                  <td>{c.departement}</td>
                  <td>{c.ville}</td>
                  <td>{gerants || <span className={styles.sansGerant}>Sans gérant</span>}</td>
                  <td>
                    {s?.scorePct != null ? (
                      <div className={styles.score} style={{ ['--statut' as string]: couleur }}>
                        <span className={styles.scoreValeur}>
                          {formaterPct(s.scorePct).replace(' %', '')}
                        </span>
                        <span className={styles.scorePiste} aria-hidden="true">
                          <span
                            className={styles.scoreRemplissage}
                            style={{ display: 'block', width: `${s.scorePct}%` }}
                          />
                        </span>
                      </div>
                    ) : (
                      <span className={styles.precision}>—</span>
                    )}
                  </td>
                  <td>
                    <span
                      className={`${styles.type} ${c.type === 'SUCCURSALE' ? styles.typeSuccursale : ''}`}
                    >
                      {c.type === 'FRANCHISE' ? 'Franchise' : 'Succursale'}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {centres.length === 0 ? (
          <p className={styles.vide}>Aucun centre ne correspond à ces filtres.</p>
        ) : null}
      </div>
    </>
  );
}
