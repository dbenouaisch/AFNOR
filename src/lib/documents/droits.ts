import { type Acteur, type CentreRef, peut } from '../droits';

export type Visibilite = 'CENTRE' | 'RESEAU_QUALITE' | 'PRIVE_QUALITE';
export type ContexteAcces = 'ESPACE_CENTRE' | 'ENVOYE_SIEGE' | 'PENDANT_AUDIT';

export interface DocumentDroits {
  centre: CentreRef;
  visibilite: Visibilite;
  deposePar: string;
  /** Engagement NF518 dont le document est la preuve (absent : document libre). */
  engagementId?: string | null;
}

export interface ContexteLecture {
  /** Un audit est en cours sur le centre : ouvre aux contrôleurs les fichiers « Centre ». */
  auditEnCours?: boolean;
  /** Audit en cours du contrôleur, pour la trace des ouvertures. */
  auditId?: string;
}

/**
 * Seule fonction qui décide si quelqu'un peut ouvrir un document (SPEC 6.6). Elle s'appuie sur la matrice 2.2 :
 * - CENTRE : l'équipe du centre (le collaborateur : ses dépôts seulement) ; le contrôleur pendant un audit ;
 * - RESEAU_QUALITE : le centre, la qualité, le contrôleur, le directeur régional pour les succursales de sa région ;
 * - PRIVE_QUALITE : la qualité seule (siège, référent, administrateur), jamais le centre.
 * Exception (décision du 30/11/2026) : toute personne de l'équipe du centre, collaborateur compris, lit les preuves
 * « Centre » ou « Réseau qualité » rattachées à un engagement, puisqu'elle doit pouvoir les vérifier.
 */
export function canAccessDocument(
  acteur: Acteur,
  doc: DocumentDroits,
  ctx: ContexteLecture = {},
): boolean {
  if (
    doc.engagementId &&
    doc.visibilite !== 'PRIVE_QUALITE' &&
    membreDuCentre(acteur, doc.centre.id)
  )
    return true;
  switch (doc.visibilite) {
    case 'CENTRE':
      return peut(acteur, 'FICHIERS_CENTRE_LIRE', {
        centre: doc.centre,
        deposePar: doc.deposePar,
        auditEnCours: ctx.auditEnCours === true,
      });
    case 'RESEAU_QUALITE':
      return peut(acteur, 'FICHIERS_RESEAU_LIRE', { centre: doc.centre });
    case 'PRIVE_QUALITE':
      return (
        acteur.actif &&
        (acteur.roleGlobal === 'SIEGE_QUALITE' ||
          acteur.roleGlobal === 'REFERENT_QUALITE' ||
          acteur.roleGlobal === 'ADMIN')
      );
  }
}

/** L'acteur actif a un rôle (gérant, responsable ou collaborateur) dans ce centre. */
const membreDuCentre = (acteur: Acteur, centreId: string) =>
  acteur.actif && acteur.affectations.some((a) => a.centreId === centreId);

/** Contexte à enregistrer dans le journal des ouvertures. */
export function contexteOuverture(
  acteur: Acteur,
  doc: DocumentDroits,
  ctx: ContexteLecture = {},
): ContexteAcces {
  if (doc.visibilite === 'CENTRE' && acteur.roleGlobal === 'CONTROLEUR' && ctx.auditEnCours)
    return 'PENDANT_AUDIT';
  const dansLeCentre = acteur.affectations.some((a) => a.centreId === doc.centre.id);
  return dansLeCentre ? 'ESPACE_CENTRE' : 'ENVOYE_SIEGE';
}
