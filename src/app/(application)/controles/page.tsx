import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigerDroit } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import { peut } from '@/lib/droits';
import {
  ErreurVerification,
  LIBELLE_STATUT_CONTROLE,
  type StatutControle,
} from '@/lib/verifications/regles';
import { lireRegistre } from '@/lib/verifications/service';
import { Pastille } from '@/ui/pastille';
import type { ParamsUrl } from '../centres/tri-filtres';
import styles from '../coquille.module.css';
import controles from './controles.module.css';
import { Liste } from './liste';
import { LegendeCarres, Matrice } from './matrice';
import { Synthese } from './synthese';

export const metadata = { title: 'Contrôles' };

const STATUTS = Object.keys(LIBELLE_STATUT_CONTROLE) as StatutControle[];
type Vue = 'matrice' | 'centre' | 'engagement';

const un = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

/**
 * Tableau de bord des vérifications NF518 : matrice centres × engagements pour le réseau, vue d'un centre
 * (un acteur limité à un seul centre y arrive directement) ou d'un engagement. Les droits sont appliqués par `lireRegistre`.
 * Le filtre `critere` porte sur le libellé du critère (le registre n'expose pas son code) ; `region` sur l'id de la région,
 * proposé parmi les régions des centres visibles (matrice et vue engagement).
 */
export default async function PageControles({
  searchParams,
}: {
  searchParams: Promise<ParamsUrl>;
}) {
  const acteur = await exigerDroit('REGISTRE_LIRE');
  const p = await searchParams;
  const db = getDb();
  const centreId = un(p.centre);
  const engagementId = un(p.engagement);
  const statut = STATUTS.find((s) => s === un(p.statut));
  // `critere` est le libellé du critère (LigneRegistre n'expose pas son code), pas un code.
  const critere = un(p.critere);
  const region = un(p.region);
  const vueDemandee = un(p.vue);

  let vue: Vue = vueDemandee === 'centre' || vueDemandee === 'engagement' ? vueDemandee : 'matrice';
  if (vue === 'centre' && !centreId) vue = 'matrice';
  if (vue === 'engagement' && !engagementId) vue = 'matrice';

  let lignes;
  try {
    lignes = await lireRegistre(
      db,
      acteur,
      vue === 'centre' ? { centreId } : vue === 'engagement' ? { engagementId } : {},
    );
  } catch (e) {
    if (e instanceof ErreurVerification) notFound();
    throw e;
  }
  // Un acteur limité à un seul centre arrive directement sur la vue de ce centre.
  const centresVisibles = new Set(lignes.map((l) => l.centre.id));
  let centreUnique: string | undefined;
  if (vue === 'matrice' && !vueDemandee && centresVisibles.size === 1) {
    vue = 'centre';
    centreUnique = [...centresVisibles][0];
  }
  const centreCourant = vue === 'centre' ? (centreId ?? centreUnique) : undefined;
  if (vue === 'centre') lignes = lignes.filter((l) => l.centre.id === centreCourant);
  if (vue !== 'matrice' && lignes.length === 0) notFound();

  // Régions proposées : celles des centres du périmètre de l'acteur (avant filtrage).
  const regions =
    vue === 'centre'
      ? []
      : await db.region.findMany({
          where: { id: { in: [...new Set(lignes.map((l) => l.centre.regionId))] } },
          select: { id: true, nom: true },
          orderBy: { nom: 'asc' },
        });
  const regionFiltree = vue !== 'centre' ? region : undefined;
  if (regionFiltree) lignes = lignes.filter((l) => l.centre.regionId === regionFiltree);

  const criteres = [...new Set(lignes.map((l) => l.engagement.critere))];
  const parCritere = critere ? lignes.filter((l) => l.engagement.critere === critere) : lignes;
  const affichees = statut ? parCritere.filter((l) => l.statut === statut) : parCritere;

  // Droit de saisie : `peut` tranche centre par centre (région et type du centre).
  const refs =
    vue === 'matrice'
      ? []
      : await db.centre.findMany({
          where: { id: { in: [...new Set(lignes.map((l) => l.centre.id))] } },
          select: { id: true, regionId: true, type: true },
        });
  const peutVerifier = new Set(
    refs.filter((c) => peut(acteur, 'VERIFICATION_ECRIRE', { centre: c })).map((c) => c.id),
  );

  const peutGererApplicabilite = new Set(
    refs.filter((c) => peut(acteur, 'APPLICABILITE_GERER', { centre: c })).map((c) => c.id),
  );

  const titre =
    vue === 'centre'
      ? `Contrôles de ${lignes[0]?.centre.nom}`
      : vue === 'engagement'
        ? `Engagement : ${lignes[0]?.engagement.libelle}`
        : 'Contrôles';
  const retour = centresVisibles.size > 1 || vue === 'engagement';
  return (
    <>
      <header className={styles.entetePage}>
        <h1>{titre}</h1>
        <span className={styles.sousTitre}>
          Statut de chaque engagement NF518 : dernière vérification, échéance et preuve.
        </span>
      </header>
      {vue !== 'matrice' && retour ? (
        <p className={controles.onglets}>
          <Link href="/controles">Retour à la matrice</Link>
        </p>
      ) : null}
      <Synthese
        lignes={parCritere}
        statutActif={statut}
        parametres={Object.fromEntries(
          Object.entries({
            vue: vueDemandee,
            centre: centreId,
            engagement: engagementId,
            region: regionFiltree,
            critere,
          }).filter((e): e is [string, string] => Boolean(e[1])),
        )}
      />
      <form method="get" className={controles.filtres}>
        <input type="hidden" name="vue" value={vue} />
        {centreCourant ? <input type="hidden" name="centre" value={centreCourant} /> : null}
        {vue === 'engagement' && engagementId ? (
          <input type="hidden" name="engagement" value={engagementId} />
        ) : null}
        {vue !== 'centre' ? (
          <label>
            Région
            <select name="region" defaultValue={regionFiltree ?? ''}>
              <option value="">Toutes</option>
              {regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nom}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {vue !== 'engagement' ? (
          <label>
            Critère
            <select name="critere" defaultValue={critere ?? ''}>
              <option value="">Tous</option>
              {criteres.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label>
          Statut
          <select name="statut" defaultValue={statut ?? ''}>
            <option value="">Tous</option>
            {STATUTS.map((s) => (
              <option key={s} value={s}>
                {LIBELLE_STATUT_CONTROLE[s]}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={styles.boutonSecondaire}>
          Filtrer
        </button>
      </form>
      {vue === 'matrice' ? (
        parCritere.length === 0 ? (
          <p className={styles.note}>Aucun contrôle à afficher.</p>
        ) : (
          <>
            <Matrice lignes={parCritere} statutAffiche={statut} />
            <LegendeCarres />
          </>
        )
      ) : (
        <Liste
          lignes={affichees}
          parCentre={vue === 'engagement'}
          peutVerifier={peutVerifier}
          peutGererApplicabilite={peutGererApplicabilite}
        />
      )}
      {vue === 'matrice' ? null : (
        <p className={styles.note}>
          <Pastille variante="doux">sans preuve</Pastille> : vérification validée sans document
          justificatif.
        </p>
      )}
    </>
  );
}
