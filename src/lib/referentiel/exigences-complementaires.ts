// Exigences des règles de certification NF 518 r6 qui ne figurent pas dans le tableau « Critère | Engagement de
// service » de la partie 2 : organisation du centre (§ 2.1.2.3 personnel, § 2.1.3.2 réclamations, § 2.1.3.3 qualité
// perçue). Elles sont suivies dans le registre comme les autres engagements, sous un critère à part pour ne pas les
// confondre avec le tableau officiel.
// Corrigé le 01/12/2026 d'après le texte des règles : réponse aux réclamations sous 5 jours ouvrables (et non 15 jours) ;
// « période d'essai » retirée (absente des règles) ; « suivi semestriel » retiré (l'engagement officiel « Suivi
// prothétique » le couvre : au moins 3 séances la 1re année, puis au moins 2 par an).

/** Clés stables : le code les reconnaît pour afficher les indicateurs calculés (réclamations, satisfaction). */
export type CleExigence = 'PERSONNEL' | 'RECLAMATIONS' | 'SATISFACTION';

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
  { cle: 'RECLAMATIONS', libelle: 'Réponse aux réclamations sous 5 jours ouvrables' },
  { cle: 'SATISFACTION', libelle: 'Mesure de la satisfaction des patients' },
];

/** Anciens intitulés renommés : la mise à jour du référentiel renomme la ligne existante (vérifications conservées). */
export const LIBELLES_RENOMMES: Readonly<Record<string, string>> = {
  'Réclamations traitées sous 15 jours': 'Réponse aux réclamations sous 5 jours ouvrables',
};

/** Intitulés retirés : supprimés s'ils n'ont encore aucune donnée rattachée, conservés sinon (et signalés). */
export const LIBELLES_RETIRES: readonly string[] = [
  "Période d'essai proposée avant l'achat",
  'Suivi tous les 6 mois après la première année',
];

/** Clé d'une exigence complémentaire d'après le libellé de l'engagement, ou null pour un engagement du tableau. */
export function cleExigence(libelleEngagement: string): CleExigence | null {
  return EXIGENCES_COMPLEMENTAIRES.find((e) => e.libelle === libelleEngagement)?.cle ?? null;
}
