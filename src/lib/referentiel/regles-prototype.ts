// Les 12 règles du prototype (écran 3), reliées aux engagements officiels de la NF 518 r6.
// RAPPROCHEMENT À VALIDER avec la direction qualité (SPEC section 9, question 22) : le prototype visait des
// engagements « reconstitués ». Trois règles ne correspondent à aucun engagement du tableau officiel mais aux
// exigences d'organisation 2.1.2 à 2.1.4 (personnel, réclamations, satisfaction), pas encore modélisées :
// diplôme et formation continue, réponse aux réclamations sous 5 jours ouvrables, enquête de satisfaction. Elles sont donc
// absentes ici et ne comptent dans aucun score.

export interface ReglePrototype {
  /** Code stable utilisé dans les fichiers d'import (ADR 0007). */
  code: string;
  /** Début de l'intitulé officiel de l'engagement visé. */
  engagement: string;
  libelle: string;
  source: 'COSIUM' | 'WIZZVILLE' | 'COSIUM_WIZZVILLE' | 'DECLARATIF';
  donneeUtilisee: string;
  seuil: number;
  unite: 'POURCENT' | 'HEURES' | 'NOMBRE';
}

export const REGLES_PROTOTYPE: readonly ReglePrototype[] = [
  {
    engagement: 'Détermination du profil auditif',
    code: 'OTOSCOPIE',
    libelle: 'Otoscopie bilatérale avant appareillage',
    source: 'WIZZVILLE',
    donneeUtilisee: 'Examen daté, lié au dossier',
    seuil: 100,
    unite: 'POURCENT',
  },
  {
    engagement: 'Audiométrie tonale liminaire',
    code: 'AUDIOMETRIE',
    libelle: 'Audiométrie tonale, vocale et seuils MCL et UCL',
    source: 'WIZZVILLE',
    donneeUtilisee: 'Audiogramme daté, mesures enregistrées',
    seuil: 100,
    unite: 'POURCENT',
  },
  {
    engagement: 'Choix des composants',
    code: 'OFFRE_100_SANTE',
    libelle: 'Offre 100 % Santé proposée pour chaque oreille',
    source: 'COSIUM',
    donneeUtilisee: 'Lignes du devis',
    seuil: 100,
    unite: 'POURCENT',
  },
  {
    engagement: 'Réglage fin',
    code: 'MESURE_IN_VIVO',
    libelle: 'Mesure in vivo après réglage',
    source: 'WIZZVILLE',
    donneeUtilisee: 'Mesures enregistrées avec la séance',
    seuil: 90,
    unite: 'POURCENT',
  },
  {
    engagement: 'Mesures audioprothétiques',
    code: 'ETALONNAGE',
    libelle: 'Étalonnage du matériel de moins de 12 mois',
    source: 'DECLARATIF',
    donneeUtilisee: 'Certificat joint, date d’échéance',
    seuil: 100,
    unite: 'POURCENT',
  },
  {
    engagement: 'Assurance et garantie',
    code: 'NOTICE_GARANTIE',
    libelle: 'Notice et garantie remises au patient',
    source: 'COSIUM',
    donneeUtilisee: 'Documents du dossier client',
    seuil: 100,
    unite: 'POURCENT',
  },
  {
    engagement: 'Suivi prothétique',
    code: 'SUIVI_3_6_12',
    libelle: 'Séances de contrôle à 3, 6 et 12 mois',
    source: 'COSIUM_WIZZVILLE',
    donneeUtilisee: 'Rendez-vous et séances tracées',
    seuil: 90,
    unite: 'POURCENT',
  },
  {
    engagement: 'Coordination et compte rendu',
    code: 'COMPTE_RENDU_MEDECIN',
    libelle: 'Ordonnance conservée et compte rendu au médecin',
    source: 'COSIUM',
    donneeUtilisee: 'Pièces jointes et envois',
    seuil: 100,
    unite: 'POURCENT',
  },
  // Le prototype indiquait « 1 » (procédure disponible) : exprimé ici en pourcentage de centres conformes.
  {
    engagement: 'Maintenance et SAV des prothèses auditives',
    code: 'PROCEDURE_SAV',
    libelle: 'Procédure SAV et accessoires disponibles',
    source: 'DECLARATIF',
    donneeUtilisee: 'Procédure déposée',
    seuil: 100,
    unite: 'POURCENT',
  },
];
