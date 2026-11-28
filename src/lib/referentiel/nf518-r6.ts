// Référentiel NF 518 « Audioprothésiste », révision 6 (mise à jour 14/05/2025, applicable 21/07/2025).
// Source : REGNF518.pdf, partie 2, tableau « Critère | Engagement de service ». Les intitulés sont ceux du
// PDF ; `page` est le numéro de page du PDF. Les colonnes Détail, Moyen et Preuve ne sont pas encore saisies.

export interface EngagementReferentiel {
  libelle: string;
  page: number;
}
export interface CritereReferentiel {
  code: string;
  libelle: string;
  engagements: EngagementReferentiel[];
}

export const REFERENTIEL_NF518_R6 = {
  code: 'NF518',
  revision: '6',
  miseAJourLe: '2025-05-14',
  applicableDepuis: '2025-07-21',
  criteres: [
    {
      code: 'ACCUEIL',
      libelle: 'Accueil',
      engagements: [
        { libelle: 'Accessibilité', page: 18 },
        { libelle: 'Accueil', page: 19 },
        { libelle: 'Compréhension', page: 20 },
      ],
    },
    {
      code: 'ZONES_DE_SERVICES',
      libelle: 'Zones de services',
      engagements: [{ libelle: 'Installations', page: 21 }],
    },
    {
      code: 'HYGIENE',
      libelle: 'Hygiène',
      engagements: [{ libelle: 'Hygiène', page: 23 }],
    },
    {
      code: 'TRACABILITE',
      libelle: 'Traçabilité',
      engagements: [
        { libelle: 'Traçabilité des prestations', page: 23 },
        { libelle: 'Enregistrement du dossier patient', page: 23 },
      ],
    },
    {
      code: 'APPAREILLAGE',
      libelle: 'Appareillage',
      engagements: [
        { libelle: 'Détermination du profil auditif', page: 24 },
        { libelle: 'Audiométrie tonale liminaire', page: 25 },
        { libelle: 'Audiométrie tonale supraliminaire', page: 25 },
        { libelle: 'Audiométrie vocale', page: 25 },
        { libelle: 'Audiométrie subjective', page: 25 },
        { libelle: 'Choix des composants', page: 26 },
        { libelle: 'Réglage fin', page: 27 },
        { libelle: "Contrôle d'efficacité prothétique", page: 28 },
        { libelle: "Bilans d'adaptation", page: 29 },
        { libelle: 'Éducation prothétique', page: 30 },
        { libelle: 'Orientation vers un médecin', page: 30 },
        { libelle: 'Coordination et compte rendu au médecin', page: 30 },
        { libelle: 'Suivi prothétique', page: 31 },
      ],
    },
    {
      code: 'MATERIEL_AUDIOPROTHETIQUE',
      libelle: 'Matériel audioprothétique',
      engagements: [
        { libelle: 'Mesures audioprothétiques', page: 32 },
        { libelle: "Prises d'empreintes du conduit auditif", page: 33 },
      ],
    },
    {
      code: 'MAINTENANCE_SAV',
      libelle: 'Maintenance et SAV des prothèses, embouts et coques',
      engagements: [
        {
          libelle: 'Maintenance et SAV des prothèses auditives, des embouts et des coques',
          page: 33,
        },
      ],
    },
    {
      code: 'ACCESSOIRES_PRESTATIONS',
      libelle: "Accessoires et prestations autour de l'appareillage",
      engagements: [
        { libelle: 'Produits de démonstration', page: 34 },
        { libelle: 'Piles', page: 34 },
        { libelle: 'Protections auriculaires', page: 35 },
        { libelle: "Produits d'entretien", page: 35 },
        { libelle: "Assurance et garantie de l'appareillage", page: 35 },
        { libelle: 'Rapport qualité / prix', page: 35 },
      ],
    },
  ] satisfies CritereReferentiel[],
};
