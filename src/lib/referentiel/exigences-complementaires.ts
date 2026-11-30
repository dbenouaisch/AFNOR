// Exigences de la NF 518 qui ne figurent pas dans le tableau « Critère | Engagement de service » de la partie 2 :
// organisation du centre (§ 2.1.2 à 2.1.4 : personnel, réclamations, satisfaction) et deux points de l'appareillage
// que le tableau ne détaille pas (période d'essai, suivi au-delà de la première année). Elles sont suivies dans le
// registre comme les autres engagements, sous un critère à part pour ne pas les confondre avec le tableau officiel.
// RAPPROCHEMENT À VALIDER avec la direction qualité : intitulés et paragraphes repris de la liste du demandeur.

/** Clés stables : le code les reconnaît pour afficher les indicateurs calculés (réclamations, satisfaction). */
export type CleExigence =
  'PERSONNEL' | 'RECLAMATIONS' | 'SATISFACTION' | 'PERIODE_ESSAI' | 'SUIVI_SEMESTRIEL';

export interface ExigenceComplementaire {
  cle: CleExigence;
  libelle: string;
}

export const CRITERE_COMPLEMENTAIRE = {
  code: 'ORGANISATION_SUIVI',
  libelle: 'Organisation et suivi',
} as const;

export const EXIGENCES_COMPLEMENTAIRES: readonly ExigenceComplementaire[] = [
  { cle: 'PERSONNEL', libelle: 'Personnel diplômé et formation continue' },
  { cle: 'RECLAMATIONS', libelle: 'Réclamations traitées sous 15 jours' },
  { cle: 'SATISFACTION', libelle: 'Mesure de la satisfaction des patients' },
  { cle: 'PERIODE_ESSAI', libelle: "Période d'essai proposée avant l'achat" },
  { cle: 'SUIVI_SEMESTRIEL', libelle: 'Suivi tous les 6 mois après la première année' },
];

/** Clé d'une exigence complémentaire d'après le libellé de l'engagement, ou null pour un engagement du tableau. */
export function cleExigence(libelleEngagement: string): CleExigence | null {
  return EXIGENCES_COMPLEMENTAIRES.find((e) => e.libelle === libelleEngagement)?.cle ?? null;
}
