// Calculs purs des scores (sans base de données). Choix retenus faute de définition dans le SPEC (question 5,
// section 9), à valider avec la direction qualité :
//  - taux d'une règle = somme des numérateurs / somme des dénominateurs sur sa fenêtre glissante (90 jours) ;
//  - score d'un engagement = moyenne simple des taux de ses règles évaluables ;
//  - score global d'un centre = moyenne simple des scores des engagements mesurés ;
//  - « suspendu » = aucune mesure depuis N jours : la règle est écartée du calcul (le score ne chute pas à tort).

export const JOUR_MS = 24 * 60 * 60 * 1000;
export const JOURS_SANS_DONNEE_PAR_DEFAUT = 3;
export const SEUIL_TENDANCE_POINTS = 1;

/** Minuit UTC du jour d'une date : toutes les dates métier sont des jours civils sans heure. */
export function jourUtc(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function ajouterJours(d: Date, n: number): Date {
  return new Date(d.getTime() + n * JOUR_MS);
}

export function arrondir2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface MesureJour {
  jour: Date;
  numerateur: number;
  denominateur: number;
}

export interface ResultatFenetre {
  numerateur: number;
  denominateur: number;
  /** Null si aucune observation (dénominateur nul) : la règle n'est pas évaluable. */
  tauxPct: number | null;
}

/** Cumule les mesures des `fenetreJours` jours se terminant au `jour` inclus. */
export function tauxSurFenetre(
  mesures: readonly MesureJour[],
  jour: Date,
  fenetreJours: number,
): ResultatFenetre {
  const fin = jourUtc(jour).getTime();
  const debut = fin - (fenetreJours - 1) * JOUR_MS;
  let numerateur = 0;
  let denominateur = 0;
  for (const m of mesures) {
    const t = jourUtc(m.jour).getTime();
    if (t < debut || t > fin) continue;
    numerateur += m.numerateur;
    denominateur += m.denominateur;
  }
  if (denominateur <= 0) return { numerateur, denominateur, tauxPct: null };
  return {
    numerateur,
    denominateur,
    tauxPct: arrondir2(Math.min(100, (numerateur / denominateur) * 100)),
  };
}

/** Vrai si la dernière mesure date de plus de `joursSansDonnee` jours (ou n'existe pas). */
export function estSuspendue(
  derniereMesure: Date | null,
  jour: Date,
  joursSansDonnee: number = JOURS_SANS_DONNEE_PAR_DEFAUT,
): boolean {
  if (!derniereMesure) return true;
  const ecart = (jourUtc(jour).getTime() - jourUtc(derniereMesure).getTime()) / JOUR_MS;
  return ecart > joursSansDonnee;
}

function moyenne(valeurs: readonly number[]): number | null {
  if (valeurs.length === 0) return null;
  return arrondir2(valeurs.reduce((a, b) => a + b, 0) / valeurs.length);
}

/** Moyenne des taux des règles évaluables ; null si aucune règle n'est évaluable. */
export function scoreEngagement(tauxDesRegles: readonly (number | null)[]): number | null {
  return moyenne(tauxDesRegles.filter((t): t is number => t !== null));
}

/** Moyenne des scores des engagements mesurés ; null si aucun engagement n'est mesuré. */
export function scoreGlobal(scoresEngagements: readonly (number | null)[]): number | null {
  return moyenne(scoresEngagements.filter((s): s is number => s !== null));
}

export type Tendance = 'HAUSSE' | 'BAISSE' | 'STABLE';

/** Compare deux scores : moins d'un point d'écart = stable. Null si l'un des deux manque. */
export function tendance(actuel: number | null, ancien: number | null): Tendance | null {
  if (actuel === null || ancien === null) return null;
  const ecart = actuel - ancien;
  if (ecart >= SEUIL_TENDANCE_POINTS) return 'HAUSSE';
  if (ecart <= -SEUIL_TENDANCE_POINTS) return 'BAISSE';
  return 'STABLE';
}

/** Moyenne pondérée à part égale de plusieurs scores de centres (conformité globale du réseau). */
export function moyenneScores(scores: readonly (number | null)[]): number | null {
  return moyenne(scores.filter((s): s is number => s !== null));
}
