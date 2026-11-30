import type { CentreType, NiveauAlerte, PrismaClient } from '@/generated/prisma/client';
import { clauseCentres } from '../acces/perimetre';
import { type Acteur, peut, perimetre } from '../droits';
import type { StatutScore } from '../referentiel/bareme';
import type { CarteCentre, PointCourbe } from './lecture';

export interface Repartition {
  aPrioriser: number;
  onYMet: number;
  bienParti: number;
  nonMesures: number;
}

/** Nombre de centres par statut. Un centre sans score est « non mesuré » : il n'est jamais compté en vert. */
export function repartitionParStatut(cartes: readonly Pick<CarteCentre, 'statut'>[]): Repartition {
  const r: Repartition = { aPrioriser: 0, onYMet: 0, bienParti: 0, nonMesures: 0 };
  for (const c of cartes) {
    const s: StatutScore | null = c.statut;
    if (s === 'A_PRIORISER') r.aPrioriser++;
    else if (s === 'ON_Y_VA') r.onYMet++;
    else if (s === 'BIEN_PARTI') r.bienParti++;
    else r.nonMesures++;
  }
  return r;
}

export interface EvolutionReseau {
  depart: PointCourbe;
  fin: PointCourbe;
  /** Écart en points de pourcentage entre le premier et le dernier point de la courbe. */
  deltaPoints: number;
}

export function evolutionDepuisCourbe(courbe: readonly PointCourbe[]): EvolutionReseau | null {
  if (courbe.length < 2) return null;
  const depart = courbe[0]!;
  const fin = courbe[courbe.length - 1]!;
  return { depart, fin, deltaPoints: Math.round((fin.valeurPct - depart.valeurPct) * 10) / 10 };
}

export interface AccueilReseau {
  /** `null` : l'acteur n'a pas le droit de voir cet indicateur, la carte est masquée. */
  actionsEnRetard: { total: number; centres: number } | null;
  alertes: { total: number; escalades: number; parNiveau: Record<NiveauAlerte, number> } | null;
  prochainAudit:
    { id: string; centreNom: string; date: string; joursRestants: number } | null | undefined;
}

const NIVEAUX: NiveauAlerte[] = ['INFORMATION', 'ALERTE', 'ESCALADE', 'RELANCE_TECHNIQUE'];

/**
 * Indicateurs complémentaires de l'accueil. Chacun est borné au périmètre de l'acteur et au filtre franchise /
 * succursale de la page, et n'est lu que si l'acteur a le droit correspondant.
 */
export async function accueilReseau(
  db: PrismaClient,
  acteur: Acteur,
  filtreType?: CentreType,
  maintenant: Date = new Date(),
): Promise<AccueilReseau> {
  const centre = {
    AND: [
      clauseCentres(perimetre(acteur, 'COCKPIT_RESEAU')),
      { actif: true },
      filtreType ? { type: filtreType } : {},
    ],
  };
  const aujourdhui = new Date(
    Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), maintenant.getUTCDate()),
  );

  const [retards, alertes, audit] = await Promise.all([
    peut(acteur, 'ACTION_ECRIRE')
      ? db.action.groupBy({
          by: ['centreId'],
          where: { centre, statut: { in: ['OUVERTE', 'EN_COURS'] }, echeance: { lt: aujourdhui } },
          _count: { _all: true },
        })
      : null,
    peut(acteur, 'CONTROLE_CONTINU_LIRE')
      ? db.alerte.groupBy({
          by: ['niveau'],
          // Les alertes de vérification NF518 sont suivies sur /controles, pas dans ces compteurs.
          where: { centre, statut: 'OUVERTE', famille: { not: 'VERIFICATION' } },
          _count: { _all: true },
        })
      : null,
    peut(acteur, 'AUDIT_LIRE')
      ? db.audit.findFirst({
          where: { centre, statut: 'PLANIFIE', dateAudit: { gte: aujourdhui } },
          orderBy: { dateAudit: 'asc' },
          include: { centre: { select: { nom: true } } },
        })
      : undefined,
  ]);

  const parNiveau = Object.fromEntries(NIVEAUX.map((n) => [n, 0])) as Record<NiveauAlerte, number>;
  for (const g of alertes ?? []) parNiveau[g.niveau] = g._count._all;

  return {
    actionsEnRetard: retards
      ? { total: retards.reduce((s, g) => s + g._count._all, 0), centres: retards.length }
      : null,
    alertes: alertes
      ? {
          total: Object.values(parNiveau).reduce((s, n) => s + n, 0),
          escalades: parNiveau.ESCALADE + parNiveau.RELANCE_TECHNIQUE,
          parNiveau,
        }
      : null,
    prochainAudit:
      audit === undefined
        ? undefined
        : audit
          ? {
              id: audit.id,
              centreNom: audit.centre.nom,
              date: audit.dateAudit.toISOString().slice(0, 10),
              joursRestants: Math.round(
                (audit.dateAudit.getTime() - aujourdhui.getTime()) / 86_400_000,
              ),
            }
          : null,
  };
}
