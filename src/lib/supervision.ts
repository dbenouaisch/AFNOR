import { timingSafeEqual } from 'node:crypto';
import type { PrismaClient } from '@/generated/prisma/client';

// État détaillé pour la supervision externe (sonde HTTP). Il ne contient que des comptages et des dates :
// aucune donnée de patient, aucun nom de centre.

export type EtatSupervision = {
  statut: 'ok' | 'degrade';
  problemes: string[];
  base: 'up' | 'down';
  traitementsNocturnes: { derniereReussite: string | null; echecsRecents: number };
  imports: { manquants: number; derniereReception: string | null };
  le: string;
};

const HEURE = 3600_000;

export async function etatSupervision(
  db: PrismaClient,
  maintenant: Date = new Date(),
): Promise<EtatSupervision> {
  const problemes: string[] = [];
  try {
    await db.$queryRaw`SELECT 1`;
  } catch {
    return {
      statut: 'degrade',
      problemes: ['Base de données injoignable'],
      base: 'down',
      traitementsNocturnes: { derniereReussite: null, echecsRecents: 0 },
      imports: { manquants: 0, derniereReception: null },
      le: maintenant.toISOString(),
    };
  }
  const il_y_a = (h: number) => new Date(maintenant.getTime() - h * HEURE);
  const [reussite, echecs, manquants, reception] = await Promise.all([
    db.tacheNocturne.findFirst({
      where: { statut: 'TERMINEE', nom: 'scores.evaluation' },
      orderBy: { finLe: 'desc' },
      select: { finLe: true },
    }),
    db.tacheNocturne.count({ where: { statut: 'ECHEC', createdAt: { gte: il_y_a(72) } } }),
    db.import.count({ where: { statut: 'MANQUANT' } }),
    db.import.findFirst({
      where: { statut: { in: ['CONTROLE', 'A_SURVEILLER'] } },
      orderBy: { recuLe: 'desc' },
      select: { recuLe: true },
    }),
  ]);
  // Le worker tourne chaque nuit : sans réussite depuis 36 h, c'est qu'il est arrêté ou en panne.
  if (!reussite?.finLe || reussite.finLe < il_y_a(36)) {
    problemes.push('Aucune évaluation nocturne réussie depuis plus de 36 heures');
  }
  if (echecs > 0)
    problemes.push(`${echecs} traitement(s) de nuit en échec définitif sur 72 heures`);
  return {
    statut: problemes.length === 0 ? 'ok' : 'degrade',
    problemes,
    base: 'up',
    traitementsNocturnes: {
      derniereReussite: reussite?.finLe?.toISOString() ?? null,
      echecsRecents: echecs,
    },
    imports: { manquants, derniereReception: reception?.recuLe?.toISOString() ?? null },
    le: maintenant.toISOString(),
  };
}

/** Comparaison à temps constant du jeton de la sonde. */
export function jetonValide(fourni: string | null, attendu: string | undefined): boolean {
  if (!attendu || attendu.length < 24 || !fourni) return false;
  const a = Buffer.from(fourni);
  const b = Buffer.from(attendu);
  return a.length === b.length && timingSafeEqual(a, b);
}
