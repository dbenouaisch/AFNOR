import Link from 'next/link';
import type { LigneRegistre } from '@/lib/verifications/service';
import { Pastille } from '@/ui/pastille';
import { Tableau, type Colonne } from '@/ui/tableau';
import { Applicabilite } from './applicabilite';
import { PastilleStatut } from './pastille-statut';
import styles from './controles.module.css';

const date = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'UTC' });

function Preuve({ ligne }: { ligne: LigneRegistre }) {
  const d = ligne.derniere;
  if (!d) return <span className={styles.vide}>—</span>;
  if (d.sansPreuve) return <Pastille variante="doux">sans preuve</Pastille>;
  if (!d.preuve || d.preuve.retiree) return <span className={styles.vide}>preuve retirée</span>;
  return (
    <a
      href={`/api/documents/${d.preuve.documentId}/view?v=${d.preuve.version}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      {d.preuve.titre}
    </a>
  );
}

/** Une ligne par engagement (vue centre) ou par centre (vue engagement). `peutVerifier` : ids des centres où l'acteur peut saisir. */
export function Liste({
  lignes,
  parCentre,
  peutVerifier,
  peutGererApplicabilite,
}: {
  lignes: LigneRegistre[];
  /** true : une ligne par centre (vue engagement) ; false : une ligne par engagement (vue centre). */
  parCentre: boolean;
  peutVerifier: ReadonlySet<string>;
  /** Ids des centres où l'acteur peut marquer un engagement applicable ou non. */
  peutGererApplicabilite: ReadonlySet<string>;
}) {
  const colonnes: Colonne<LigneRegistre>[] = [
    parCentre
      ? {
          cle: 'centre',
          titre: 'Centre',
          rendu: (l) => (
            <Link href={`/controles?vue=centre&centre=${l.centre.id}`}>{l.centre.nom}</Link>
          ),
        }
      : {
          cle: 'engagement',
          titre: 'Engagement',
          rendu: (l) => (
            <Link href={`/controles?vue=engagement&engagement=${l.engagement.id}`}>
              {l.engagement.libelle}
            </Link>
          ),
        },
    { cle: 'statut', titre: 'Statut', rendu: (l) => <PastilleStatut statut={l.statut} /> },
    {
      cle: 'verifieLe',
      titre: 'Vérifié le',
      rendu: (l) => (l.derniere ? date(l.derniere.verifieLe) : '—'),
    },
    { cle: 'par', titre: 'Par', rendu: (l) => l.derniere?.verifiePar ?? '—' },
    {
      cle: 'echeance',
      titre: 'Échéance',
      rendu: (l) => (l.derniere ? date(l.derniere.echeance) : '—'),
    },
    { cle: 'preuve', titre: 'Preuve', rendu: (l) => <Preuve ligne={l} /> },
    {
      cle: 'action',
      titre: 'Action',
      rendu: (l) => (
        <>
          {peutVerifier.has(l.centre.id) && l.statut !== 'NON_APPLICABLE' ? (
            <Link
              className={styles.action}
              href={`/controles/${l.centre.id}/${l.engagement.id}`}
              aria-label={`Vérifier : ${l.engagement.libelle}`}
            >
              Vérifier
            </Link>
          ) : null}
          {peutGererApplicabilite.has(l.centre.id) ? (
            <Applicabilite
              centreId={l.centre.id}
              engagementId={l.engagement.id}
              libelle={l.engagement.libelle}
              nonApplicable={l.statut === 'NON_APPLICABLE'}
            />
          ) : null}
        </>
      ),
    },
  ];
  return (
    <Tableau
      legende={parCentre ? 'Contrôles de l’engagement par centre' : 'Contrôles du centre'}
      colonnes={colonnes}
      lignes={lignes as unknown as (LigneRegistre & Record<string, unknown>)[]}
      largeurMin={860}
      vide="Aucun contrôle ne correspond à ces filtres."
    />
  );
}
