import type { NiveauAlerte } from '@/generated/prisma/client';

/** Seuils et durées du SPEC 4.5. Hypothèse : « pendant N semaines » = tous les scores de la période sont sous le seuil. */
export const SEUIL_INFORMATION = 90;
export const SEUIL_ALERTE = 80;
export const SEUIL_ESCALADE = 70;
export const JOURS_ALERTE = 14;
export const JOURS_ESCALADE = 28;

export type NiveauScore = Extract<NiveauAlerte, 'INFORMATION' | 'ALERTE' | 'ESCALADE'>;
export const RANG: Record<NiveauScore, number> = { INFORMATION: 1, ALERTE: 2, ESCALADE: 3 };

export const LIBELLE_NIVEAU: Record<NiveauAlerte, string> = {
  INFORMATION: 'Information',
  ALERTE: 'Alerte',
  ESCALADE: 'Escalade',
  RELANCE_TECHNIQUE: 'Relance technique',
};

const JOUR_MS = 86_400_000;

/**
 * Niveau d'alerte qui correspond à l'historique des scores d'une exigence (un score par jour, du plus ancien au plus récent) :
 * - Escalade : tous les scores des 28 derniers jours sont sous 70 %, et l'historique couvre ces 28 jours ;
 * - Alerte : tous les scores des 14 derniers jours sont sous 80 %, et l'historique couvre ces 14 jours ;
 * - Information : le dernier score est sous 90 % ;
 * - rien sinon (ou sans aucun score).
 */
export function niveauCible(
  historique: readonly { jour: Date; pct: number }[],
  aujourdhui: Date,
): NiveauScore | null {
  if (historique.length === 0) return null;
  const j = Date.UTC(
    aujourdhui.getUTCFullYear(),
    aujourdhui.getUTCMonth(),
    aujourdhui.getUTCDate(),
  );
  const tri = [...historique].sort((a, b) => a.jour.getTime() - b.jour.getTime());
  const dernier = tri[tri.length - 1]!;
  if (dernier.pct >= SEUIL_INFORMATION) return null;
  const tenuDepuis = (jours: number, seuil: number) => {
    const debut = j - (jours - 1) * JOUR_MS;
    if (tri[0]!.jour.getTime() > debut) return false;
    return tri.filter((h) => h.jour.getTime() >= debut).every((h) => h.pct < seuil);
  };
  if (tenuDepuis(JOURS_ESCALADE, SEUIL_ESCALADE)) return 'ESCALADE';
  if (tenuDepuis(JOURS_ALERTE, SEUIL_ALERTE)) return 'ALERTE';
  return 'INFORMATION';
}
