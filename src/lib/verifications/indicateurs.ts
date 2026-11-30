import type { PrismaClient } from '@/generated/prisma/client';
import type { CleExigence } from '../referentiel/exigences-complementaires';

/**
 * Indicateurs calculés à partir des données déjà saisies dans l'application, affichés à côté de la vérification
 * humaine d'une exigence complémentaire. Ils éclairent la vérification, ils ne la remplacent pas et ne changent aucun
 * statut du registre. Fenêtre : les 12 derniers mois.
 */
export interface Indicateur {
  libelle: string;
  valeur: string;
  detail: string;
  /** Vrai quand le chiffre montre un écart à l'exigence. */
  ecart: boolean;
}

const JOUR_MS = 86_400_000;
export const DELAI_RECLAMATION_JOURS = 15;
const FENETRE_JOURS = 365;

export interface ReclamationLue {
  creeLe: Date;
  clotureeLe: Date | null;
  statut: 'OUVERTE' | 'EN_COURS' | 'CLOTUREE' | 'ANNULEE';
}

const jours = (a: Date, b: Date) => Math.floor((b.getTime() - a.getTime()) / JOUR_MS);

/** Réclamations : part clôturée sous 15 jours, et réclamations encore ouvertes au-delà de 15 jours. */
export function indicateurReclamations(
  rs: readonly ReclamationLue[],
  aujourdhui: Date,
): Indicateur {
  const utiles = rs.filter((r) => r.statut !== 'ANNULEE');
  const cloturees = utiles.filter((r) => r.statut === 'CLOTUREE' && r.clotureeLe);
  const dansLeDelai = cloturees.filter(
    (r) => jours(r.creeLe, r.clotureeLe!) <= DELAI_RECLAMATION_JOURS,
  ).length;
  const enRetard = utiles.filter(
    (r) => r.statut !== 'CLOTUREE' && jours(r.creeLe, aujourdhui) > DELAI_RECLAMATION_JOURS,
  ).length;
  if (utiles.length === 0)
    return {
      libelle: 'Réclamations (12 mois)',
      valeur: 'Aucune',
      detail: 'Aucune réclamation saisie dans l’application sur les 12 derniers mois.',
      ecart: false,
    };
  const pct = cloturees.length ? Math.round((100 * dansLeDelai) / cloturees.length) : 0;
  return {
    libelle: 'Réclamations clôturées sous 15 jours (12 mois)',
    valeur: cloturees.length ? `${pct} %` : '—',
    detail:
      `${dansLeDelai} sur ${cloturees.length} clôturée${cloturees.length > 1 ? 's' : ''}` +
      (enRetard
        ? ` · ${enRetard} encore ouverte${enRetard > 1 ? 's' : ''} depuis plus de 15 jours`
        : ''),
    ecart: enRetard > 0 || dansLeDelai < cloturees.length,
  };
}

export type SatisfactionLue =
  'TRES_SATISFAIT' | 'SATISFAIT' | 'MITIGE' | 'PEU_SATISFAIT' | 'PAS_SATISFAIT';

/** Satisfaction : part des séances réalisées où le patient se dit satisfait ou très satisfait. */
export function indicateurSatisfaction(notes: readonly SatisfactionLue[]): Indicateur {
  if (notes.length === 0)
    return {
      libelle: 'Satisfaction des patients (12 mois)',
      valeur: 'Aucune mesure',
      detail: 'Aucune séance de suivi avec le ressenti du patient sur les 12 derniers mois.',
      ecart: true,
    };
  const satisfaits = notes.filter((n) => n === 'TRES_SATISFAIT' || n === 'SATISFAIT').length;
  const insatisfaits = notes.filter((n) => n === 'PEU_SATISFAIT' || n === 'PAS_SATISFAIT').length;
  return {
    libelle: 'Patients satisfaits ou très satisfaits (12 mois)',
    valeur: `${Math.round((100 * satisfaits) / notes.length)} %`,
    detail:
      `${satisfaits} sur ${notes.length} séance${notes.length > 1 ? 's' : ''} de suivi` +
      (insatisfaits ? ` · ${insatisfaits} peu ou pas satisfait${insatisfaits > 1 ? 's' : ''}` : ''),
    ecart: insatisfaits > 0,
  };
}

/** Indicateurs d'une exigence complémentaire pour un centre (aucun pour les exigences non mesurables). */
export async function indicateursExigence(
  db: PrismaClient,
  centreId: string,
  cle: CleExigence | null,
  aujourdhui: Date = new Date(),
): Promise<Indicateur[]> {
  const depuis = new Date(aujourdhui.getTime() - FENETRE_JOURS * JOUR_MS);
  if (cle === 'RECLAMATIONS') {
    const rs = await db.action.findMany({
      where: { centreId, type: 'RECLAMATION', createdAt: { gte: depuis } },
      select: { createdAt: true, clotureeLe: true, statut: true },
    });
    return [
      indicateurReclamations(
        rs.map((r) => ({ creeLe: r.createdAt, clotureeLe: r.clotureeLe, statut: r.statut })),
        aujourdhui,
      ),
    ];
  }
  if (cle === 'SATISFACTION') {
    const ss = await db.seanceControle.findMany({
      where: {
        dossier: { centreId },
        statut: 'REALISEE',
        satisfaction: { not: null },
        dateRealisee: { gte: depuis },
      },
      select: { satisfaction: true },
    });
    return [indicateurSatisfaction(ss.map((s) => s.satisfaction!))];
  }
  return [];
}
