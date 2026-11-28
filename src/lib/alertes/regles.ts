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

export const SEMAINES_HEATMAP = 12;

/**
 * Moyenne hebdomadaire des scores d'un centre sur `semaines` semaines glissantes se terminant à `aujourdhui`
 * (la dernière case couvre les 7 derniers jours). Une semaine sans score vaut `null`.
 */
export function moyennesHebdomadaires(
  historique: readonly { jour: Date; pct: number }[],
  aujourdhui: Date,
  semaines: number = SEMAINES_HEATMAP,
): (number | null)[] {
  const fin = Date.UTC(
    aujourdhui.getUTCFullYear(),
    aujourdhui.getUTCMonth(),
    aujourdhui.getUTCDate(),
  );
  const somme = new Array<number>(semaines).fill(0);
  const nb = new Array<number>(semaines).fill(0);
  for (const h of historique) {
    const age = Math.floor((fin - h.jour.getTime()) / JOUR_MS);
    if (age < 0 || age >= semaines * 7) continue;
    const i = semaines - 1 - Math.floor(age / 7);
    somme[i]! += h.pct;
    nb[i]! += 1;
  }
  return somme.map((s, i) => (nb[i]! === 0 ? null : Math.round((s / nb[i]!) * 10) / 10));
}

export type TeinteHeatmap = 'danger' | 'attention' | 'ok' | 'vide';
export function teinteScore(pct: number | null): TeinteHeatmap {
  if (pct === null) return 'vide';
  if (pct < SEUIL_ESCALADE) return 'danger';
  if (pct < SEUIL_INFORMATION) return 'attention';
  return 'ok';
}
