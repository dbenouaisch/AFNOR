import type { PrismaClient } from '@/generated/prisma/client';
import { journaliser } from '../journal';
import {
  JOURS_SANS_DONNEE_PAR_DEFAUT,
  ajouterJours,
  estSuspendue,
  jourUtc,
  scoreEngagement,
  scoreGlobal,
  tauxSurFenetre,
  type MesureJour,
} from './calcul';

export const CLE_JOURS_SANS_DONNEE = 'evaluation.jours_sans_donnee';

export interface BilanEvaluation {
  jours: number;
  centres: number;
  evaluations: number;
  suspendues: number;
  scores: number;
}

export async function joursSansDonnee(db: PrismaClient): Promise<number> {
  const p = await db.parametre.findUnique({ where: { cle: CLE_JOURS_SANS_DONNEE } });
  const n = p ? Number(p.valeur) : NaN;
  return Number.isInteger(n) && n > 0 ? n : JOURS_SANS_DONNEE_PAR_DEFAUT;
}

/**
 * Évaluation nocturne pour un ou plusieurs jours : une évaluation par règle active et par centre actif,
 * puis les scores par engagement et le score global. Rejouable : les résultats du jour sont remplacés.
 * Les mesures sont lues une seule fois pour toute la période.
 */
export async function evaluerJours(
  db: PrismaClient,
  jours: readonly Date[],
  options: { centreIds?: string[] } = {},
): Promise<BilanEvaluation> {
  const liste = [...new Set(jours.map((j) => jourUtc(j).getTime()))].sort().map((t) => new Date(t));
  if (liste.length === 0) return { jours: 0, centres: 0, evaluations: 0, suspendues: 0, scores: 0 };

  const [centres, regles, delai] = await Promise.all([
    db.centre.findMany({
      where: { actif: true, ...(options.centreIds ? { id: { in: options.centreIds } } : {}) },
      select: { id: true },
    }),
    db.regle.findMany({
      where: { actif: true },
      select: { id: true, engagementId: true, fenetreJours: true },
    }),
    joursSansDonnee(db),
  ]);
  const centreIds = centres.map((c) => c.id);
  const fenetreMax = Math.max(1, ...regles.map((r) => r.fenetreJours));
  const premier = ajouterJours(liste[0]!, -(fenetreMax - 1));
  const dernier = liste[liste.length - 1]!;

  const lignes = await db.mesure.findMany({
    where: { centreId: { in: centreIds }, jour: { gte: premier, lte: dernier } },
    select: { regleId: true, centreId: true, jour: true, numerateur: true, denominateur: true },
  });
  const parCle = new Map<string, MesureJour[]>();
  for (const l of lignes) {
    const k = `${l.centreId}|${l.regleId}`;
    const a = parCle.get(k) ?? [];
    a.push({ jour: l.jour, numerateur: l.numerateur, denominateur: l.denominateur });
    parCle.set(k, a);
  }
  // Dernière mesure antérieure à la fenêtre lue : sans elle, une règle mesurée il y a longtemps paraîtrait « jamais mesurée ».
  const dernieres = await db.mesure.groupBy({
    by: ['centreId', 'regleId'],
    where: { centreId: { in: centreIds }, jour: { lte: dernier } },
    _max: { jour: true },
  });
  const derniereParCle = new Map(dernieres.map((d) => [`${d.centreId}|${d.regleId}`, d._max.jour]));

  const evaluations: {
    regleId: string;
    centreId: string;
    jour: Date;
    numerateur: number;
    denominateur: number;
    tauxPct: number | null;
    fenetreJours: number;
    suspendue: boolean;
  }[] = [];
  const scores: { centreId: string; engagementId: string | null; jour: Date; valeurPct: number }[] =
    [];
  let suspendues = 0;

  const engagementsDesRegles = new Map<string, string[]>();
  for (const r of regles) {
    engagementsDesRegles.set(r.engagementId, [
      ...(engagementsDesRegles.get(r.engagementId) ?? []),
      r.id,
    ]);
  }

  for (const jour of liste) {
    for (const centreId of centreIds) {
      const tauxParRegle = new Map<string, number | null>();
      for (const r of regles) {
        const cle = `${centreId}|${r.id}`;
        const mesures = parCle.get(cle) ?? [];
        // Seules les mesures jusqu'à ce jour comptent pour la suspension (rejeu d'une période passée).
        const derniere = mesures
          .filter((m) => m.jour.getTime() <= jour.getTime())
          .reduce<Date | null>(
            (acc, m) => (!acc || m.jour > acc ? m.jour : acc),
            derniereParCle.get(cle) && derniereParCle.get(cle)!.getTime() <= jour.getTime()
              ? derniereParCle.get(cle)!
              : null,
          );
        const suspendue = estSuspendue(derniere, jour, delai);
        const f = tauxSurFenetre(mesures, jour, r.fenetreJours);
        if (suspendue) suspendues += 1;
        evaluations.push({
          regleId: r.id,
          centreId,
          jour,
          numerateur: f.numerateur,
          denominateur: f.denominateur,
          tauxPct: suspendue ? null : f.tauxPct,
          fenetreJours: r.fenetreJours,
          suspendue,
        });
        tauxParRegle.set(r.id, suspendue ? null : f.tauxPct);
      }
      const parEngagement: (number | null)[] = [];
      for (const [engagementId, regleIds] of engagementsDesRegles) {
        const s = scoreEngagement(regleIds.map((id) => tauxParRegle.get(id) ?? null));
        parEngagement.push(s);
        if (s !== null) scores.push({ centreId, engagementId, jour, valeurPct: s });
      }
      const g = scoreGlobal(parEngagement);
      if (g !== null) scores.push({ centreId, engagementId: null, jour, valeurPct: g });
    }
  }

  await db.$transaction(
    async (tx) => {
      const where = { centreId: { in: centreIds }, jour: { in: liste } };
      await tx.evaluation.deleteMany({ where });
      await tx.score.deleteMany({ where });
      for (let i = 0; i < evaluations.length; i += 5000) {
        await tx.evaluation.createMany({ data: evaluations.slice(i, i + 5000) });
      }
      for (let i = 0; i < scores.length; i += 5000) {
        await tx.score.createMany({ data: scores.slice(i, i + 5000) });
      }
    },
    { timeout: 120_000 },
  );

  const bilan = {
    jours: liste.length,
    centres: centreIds.length,
    evaluations: evaluations.length,
    suspendues,
    scores: scores.length,
  };
  await journaliser(db, {
    utilisateurId: null,
    action: 'EVALUATION_NOCTURNE',
    entite: 'Evaluation',
    apres: {
      ...bilan,
      du: liste[0]!.toISOString().slice(0, 10),
      au: dernier.toISOString().slice(0, 10),
    },
  });
  return bilan;
}

/** Évaluation de la nuit : le jour courant uniquement. */
export function evaluerNuit(db: PrismaClient, jour: Date = new Date()): Promise<BilanEvaluation> {
  return evaluerJours(db, [jour]);
}
