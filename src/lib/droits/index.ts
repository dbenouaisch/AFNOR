import { MATRICE } from './matrice';
import type { Acteur, Action, Cible, Droit } from './types';

export * from './types';
export { MATRICE } from './matrice';

export interface Decision {
  autorise: boolean;
  /** Vrai si l'autorisation repose sur une case [?] de la matrice, à valider avec le métier. */
  aValider: boolean;
}

const REFUS: Decision = { autorise: false, aValider: false };

/** Un droit effectif : le droit de la matrice, et les centres auxquels il s'applique pour un rôle par centre. */
interface DroitEffectif {
  droit: Droit;
  /** Défini pour un rôle par centre : seul ce centre est concerné. */
  centreId?: string;
}

function droitsEffectifs(acteur: Acteur, action: Action): DroitEffectif[] {
  const regles = MATRICE[action];
  const resultat: DroitEffectif[] = [];
  const global = acteur.roleGlobal ? regles[acteur.roleGlobal] : undefined;
  if (global) resultat.push({ droit: global });
  for (const a of acteur.affectations) {
    const droit = regles[a.role];
    if (droit) resultat.push({ droit, centreId: a.centreId });
  }
  return resultat;
}

function correspond(acteur: Acteur, e: DroitEffectif, cible: Cible | undefined): boolean {
  const centre = cible?.centre;
  switch (e.droit.portee) {
    case 'RESEAU':
      return true;
    case 'CENTRE':
      // Sans cible : « a-t-il ce droit quelque part ? ». Avec cible : uniquement dans ses centres.
      return centre ? centre.id === e.centreId : true;
    case 'REGION':
      if (!acteur.regionId) return false;
      return centre ? centre.regionId === acteur.regionId && centre.type === 'SUCCURSALE' : true;
    case 'ASSIGNE':
      return !!centre && centre.id === e.centreId && cible?.assigneAActeur === true;
    case 'SIENS':
      return !!centre && centre.id === e.centreId && cible?.deposePar === acteur.id;
    case 'AUDIT':
      return !!centre && cible?.auditEnCours === true;
    case 'SIENNES':
      return cible?.auteurId === acteur.id;
  }
}

/**
 * Répond à « cet utilisateur peut-il faire cette action sur cette cible ? ».
 * Sans cible, la question devient « a-t-il ce droit quelque part ? » pour les portées simples ;
 * les portées conditionnelles (assigné, siens, audit, siennes) exigent une cible.
 * Un utilisateur désactivé n'a aucun droit. Les droits de plusieurs rôles s'additionnent.
 */
export function decider(acteur: Acteur, action: Action, cible?: Cible): Decision {
  if (!acteur.actif) return REFUS;
  const accordes = droitsEffectifs(acteur, action).filter((e) => correspond(acteur, e, cible));
  if (accordes.length === 0) return REFUS;
  // Si au moins un droit ferme (sans [?]) s'applique, l'autorisation est ferme.
  return { autorise: true, aValider: accordes.every((e) => e.droit.aValider === true) };
}

export function peut(acteur: Acteur, action: Action, cible?: Cible): boolean {
  return decider(acteur, action, cible).autorise;
}

export type Perimetre =
  | { type: 'AUCUN' }
  | { type: 'TOUS'; conditionnel: boolean }
  | { type: 'REGION'; regionId: string }
  | { type: 'CENTRES'; centreIds: string[]; conditionnel: boolean };

/**
 * Périmètre de centres sur lequel porte une action, pour construire les requêtes (clause « where »).
 * `conditionnel` indique qu'une condition par objet (assigné, siens, audit, siennes) reste à vérifier avec `peut`.
 */
export function perimetre(acteur: Acteur, action: Action): Perimetre {
  if (!acteur.actif) return { type: 'AUCUN' };
  const effectifs = droitsEffectifs(acteur, action);
  const conditionnel = (p: Droit['portee']) => ['ASSIGNE', 'SIENS', 'AUDIT', 'SIENNES'].includes(p);

  const tous = effectifs.filter(
    (e) =>
      e.droit.portee === 'RESEAU' || e.droit.portee === 'AUDIT' || e.droit.portee === 'SIENNES',
  );
  if (tous.length > 0) {
    return { type: 'TOUS', conditionnel: tous.every((e) => conditionnel(e.droit.portee)) };
  }
  const centreIds = new Set<string>();
  let toutConditionnel = true;
  for (const e of effectifs) {
    if (e.centreId && e.droit.portee !== 'REGION') {
      centreIds.add(e.centreId);
      if (!conditionnel(e.droit.portee)) toutConditionnel = false;
    }
  }
  if (centreIds.size > 0)
    return { type: 'CENTRES', centreIds: [...centreIds], conditionnel: toutConditionnel };
  if (acteur.regionId && effectifs.some((e) => e.droit.portee === 'REGION')) {
    return { type: 'REGION', regionId: acteur.regionId };
  }
  return { type: 'AUCUN' };
}
