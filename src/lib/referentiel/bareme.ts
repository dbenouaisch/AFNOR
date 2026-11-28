// Barème unique des statuts de score (SPEC section 9, question 6). Les seuils ne sont jamais écrits en
// dur dans les écrans : ils viennent des paramètres (table Parametre), réglables par le siège qualité.

export type StatutScore = 'A_PRIORISER' | 'ON_Y_VA' | 'BIEN_PARTI';

export interface SeuilsBareme {
  /** Score strictement inférieur : « À prioriser ». */
  aPrioriser: number;
  /** Score supérieur ou égal : « Bien parti ». Entre les deux : « On s'y met ». */
  bienParti: number;
}

export const CLES_PARAMETRES = {
  seuilAPrioriser: 'bareme.seuil_a_prioriser',
  seuilBienParti: 'bareme.seuil_bien_parti',
} as const;

// Valeurs de l'écran « Mes centres » du prototype, reprises à titre de défaut.
export const PARAMETRES_PAR_DEFAUT: Record<string, { valeur: string; description: string }> = {
  [CLES_PARAMETRES.seuilAPrioriser]: {
    valeur: '70',
    description: 'Score (en %) en dessous duquel un centre est « À prioriser ».',
  },
  [CLES_PARAMETRES.seuilBienParti]: {
    valeur: '90',
    description: 'Score (en %) à partir duquel un centre est « Bien parti » (objectif interne).',
  },
};

export const LIBELLES_STATUT: Record<StatutScore, string> = {
  A_PRIORISER: 'À prioriser',
  ON_Y_VA: "On s'y met",
  BIEN_PARTI: 'Bien parti',
};

export function validerSeuils(seuils: SeuilsBareme): void {
  const { aPrioriser, bienParti } = seuils;
  if (!Number.isFinite(aPrioriser) || !Number.isFinite(bienParti)) {
    throw new Error('Les seuils doivent être des nombres.');
  }
  if (aPrioriser < 0 || bienParti > 100) {
    throw new Error('Les seuils doivent être compris entre 0 et 100.');
  }
  if (aPrioriser >= bienParti) {
    throw new Error('Le seuil « À prioriser » doit être inférieur au seuil « Bien parti ».');
  }
}

export function statutDuScore(scorePct: number, seuils: SeuilsBareme): StatutScore {
  validerSeuils(seuils);
  if (!Number.isFinite(scorePct) || scorePct < 0 || scorePct > 100) {
    throw new Error('Un score est un pourcentage compris entre 0 et 100.');
  }
  if (scorePct < seuils.aPrioriser) return 'A_PRIORISER';
  if (scorePct < seuils.bienParti) return 'ON_Y_VA';
  return 'BIEN_PARTI';
}

/** Construit les seuils depuis les lignes Parametre ; une clé absente prend la valeur par défaut. */
export function seuilsDepuisParametres(
  parametres: { cle: string; valeur: string }[],
): SeuilsBareme {
  const lire = (cle: string) => {
    const ligne = parametres.find((p) => p.cle === cle);
    return Number(ligne?.valeur ?? PARAMETRES_PAR_DEFAUT[cle]!.valeur);
  };
  const seuils = {
    aPrioriser: lire(CLES_PARAMETRES.seuilAPrioriser),
    bienParti: lire(CLES_PARAMETRES.seuilBienParti),
  };
  validerSeuils(seuils);
  return seuils;
}
