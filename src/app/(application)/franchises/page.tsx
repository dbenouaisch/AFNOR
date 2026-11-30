import Link from 'next/link';
import { exigerDroit } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import { peut } from '@/lib/droits';
import { centresSansProprietaire, listerFranchises } from '@/lib/franchises/service';
import { afficherTelephone } from '@/lib/franchises/telephone';
import { CarteKpi } from '@/ui/carte-kpi';
import { Pastille } from '@/ui/pastille';
import styles from '../gestion/gestion.module.css';
import { FormulaireNouveauFranchise } from './formulaires';
import local from './franchises.module.css';
import { COMPTE } from './libelles';

export const metadata = { title: 'Franchisés · Idéal Audition Qualité' };

const sansAccents = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

export default async function PageFranchises({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const acteur = await exigerDroit('FRANCHISE_LIRE');
  const db = getDb();
  const gere = peut(acteur, 'FRANCHISE_GERER');
  const [franchises, libres, totalFranchises] = await Promise.all([
    listerFranchises(db, acteur),
    centresSansProprietaire(db),
    db.centre.count({ where: { type: 'FRANCHISE', actif: true } }),
  ]);
  const brut = (await searchParams).q;
  const q = (Array.isArray(brut) ? brut[0] : brut)?.trim() ?? '';
  const filtre = sansAccents(q);
  const visibles = filtre
    ? franchises.filter((f) =>
        sansAccents(
          [
            f.prenom,
            f.nom,
            f.email,
            f.telephone ?? '',
            ...f.centres.map((c) => `${c.nom} ${c.ville}`),
          ].join(' '),
        ).includes(filtre),
      )
    : franchises;
  const actifs = franchises.filter((f) => f.actif).length;
  const invites = franchises.filter((f) => f.compte === 'INVITE').length;
  const sansTelephone = franchises.filter((f) => f.actif && !f.telephone).length;

  return (
    <>
      <header className={styles.hero}>
        <div>
          <h1>Franchisés</h1>
          <p>
            Qui possède quelles boutiques, et comment le joindre. Rattacher un centre ouvre l’accès
            du franchisé ; le détacher le ferme.
          </p>
        </div>
        <span className={styles.profil}>{gere ? 'Gestion' : 'Lecture seule'}</span>
      </header>

      <div className={styles.kpis}>
        <CarteKpi
          libelle="Franchisés actifs"
          valeur={String(actifs)}
          delta={`${invites} invitation(s) en attente`}
        />
        <CarteKpi
          libelle="Centres franchisés"
          valeur={String(totalFranchises)}
          delta={`${totalFranchises - libres.length} avec propriétaire`}
        />
        <CarteKpi
          libelle="Sans propriétaire"
          valeur={String(libres.length)}
          delta={libres.length > 0 ? 'À rattacher' : 'Tous rattachés'}
          tonDelta={libres.length > 0 ? 'attention' : 'ok'}
        />
        <CarteKpi
          libelle="Téléphone manquant"
          valeur={String(sansTelephone)}
          delta={sansTelephone > 0 ? 'Fiches à compléter' : 'Fiches complètes'}
          tonDelta={sansTelephone > 0 ? 'attention' : 'ok'}
        />
      </div>

      <form className={local.recherche} role="search">
        <label className={styles.champ}>
          Rechercher
          <input
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Nom, e-mail, téléphone, centre, ville"
          />
        </label>
        <button type="submit" className={styles.principal}>
          Filtrer
        </button>
        {q ? <Link href="/franchises">Effacer</Link> : null}
      </form>

      <div className={`${styles.carte} ${styles.tableau}`}>
        {visibles.length === 0 ? (
          <p className={styles.vide}>
            {q ? 'Aucun franchisé ne correspond.' : 'Aucun franchisé pour le moment.'}
          </p>
        ) : (
          <table>
            <caption className="sr-only">Franchisés et leurs centres</caption>
            <thead>
              <tr>
                <th scope="col">Nom</th>
                <th scope="col">Prénom</th>
                <th scope="col">E-mail</th>
                <th scope="col">Téléphone</th>
                <th scope="col">Centres</th>
                <th scope="col">Compte</th>
                <th scope="col">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((f) => (
                <tr key={f.id}>
                  <td>
                    <Link href={`/franchises/${f.id}`} className={local.nomLien}>
                      {f.nom.toUpperCase()}
                    </Link>
                  </td>
                  <td>{f.prenom}</td>
                  <td>
                    <a href={`mailto:${f.email}`} className={local.email}>
                      {f.email}
                    </a>
                  </td>
                  <td className={local.nowrap}>
                    {f.telephone ? (
                      <a href={`tel:${f.telephone}`}>{afficherTelephone(f.telephone)}</a>
                    ) : (
                      <span className={local.manquant}>À compléter</span>
                    )}
                  </td>
                  <td>
                    {f.centres.length === 0 ? (
                      <span className={local.manquant}>Aucun centre</span>
                    ) : (
                      <span className={local.puces}>
                        {f.centres.map((c) => (
                          <span key={c.id} className={local.puceCentre}>
                            {c.nom} <small>{c.ville}</small>
                          </span>
                        ))}
                      </span>
                    )}
                  </td>
                  <td>
                    <Pastille variante={COMPTE[f.compte].variante}>
                      {COMPTE[f.compte].texte}
                    </Pastille>
                  </td>
                  <td>
                    <Link href={`/franchises/${f.id}`} className={local.gerer}>
                      {gere ? 'Gérer' : 'Voir'}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {gere ? (
        <section className={styles.section} aria-labelledby="nouveau">
          <h2 id="nouveau">Nouveau franchisé</h2>
          <p className={styles.intro}>
            L’e-mail devient son identifiant de connexion. Seuls les centres franchisés sans
            propriétaire sont proposés.
          </p>
          <div className={styles.carte}>
            <FormulaireNouveauFranchise centres={libres} />
          </div>
        </section>
      ) : null}
    </>
  );
}
