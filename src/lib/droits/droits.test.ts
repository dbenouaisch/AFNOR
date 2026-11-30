import { describe, expect, it } from 'vitest';
import { decider, MATRICE, peut, perimetre } from './index';
import { ACTIONS, type Acteur, type Action, type CentreRef, type Cible, type Role } from './types';

const ROLES: Role[] = [
  'GERANT',
  'RESPONSABLE',
  'COLLABORATEUR',
  'SIEGE_QUALITE',
  'REFERENT_QUALITE',
  'CONTROLEUR',
  'DIRECTEUR_REGIONAL',
  'ADMIN',
];
const ROLES_CENTRE: Role[] = ['GERANT', 'RESPONSABLE', 'COLLABORATEUR'];

/**
 * Matrice 2.2 de SPEC.md retranscrite à part, en clair, pour détecter une erreur de saisie dans MATRICE.
 * Colonnes dans l'ordre de ROLES : GER RESP COLL SIEG REF CTRL DIR ADM.
 * Codes : - aucun · R réseau · C (c) · G (r) · A (a) · S ses dépôts · U (au) · N les siennes.
 * Un « ? » final marque une case [?] à valider.
 */
const GRILLE: Record<Action, string> = {
  COCKPIT_RESEAU: '-  -  -  R  R  R  G? R',
  SCORE_CENTRE: 'C  C  -  R  R  R  G  R',
  FICHE_CENTRE: '-  -  -  R  R  R  G  R',
  VUE_CENTRE: 'C  C  C  -  -  -  -  -',
  TACHE_REMPLIR: 'C  C  A  -  -  -  -  -',
  ACTION_ECRIRE: 'C? C  -  R  R  R  G? R',
  ACTION_LIRE: 'C  C  C  R  R  R  G  R',
  ACTION_ROUVRIR: '-  -  -  R? -  -  -  R?',
  FICHIER_DEPOSER: 'C  C  A  R  R  -  -  R',
  FICHIER_ENVOYER_SIEGE: 'C  C? -  -  -  -  -  -',
  FICHIERS_CENTRE_LIRE: 'C  C  S  -  -  U  -  -',
  FICHIERS_RESEAU_LIRE: 'C  C  -  R  R  R  G  R',
  PREUVE_VALIDER: '-  -  -  R  R  R? -  R',
  IMPORTS_LIRE: '-  -  -  R  R  R  -  R',
  IMPORTS_ECRIRE: '-  -  -  -  -  -  -  R',
  IMPORTS_DEPOT_MANUEL: '-  -  -  R  -  -  -  R',
  CONTROLE_CONTINU_LIRE: '-  -  -  R  R  R  G  R',
  AUDIT_MENER: '-  -  -  -  -  R  -  -',
  AUDIT_PLANIFIER: '-  -  -  R? R? -  -  R?',
  AUDIT_LIRE: 'C  C  -  R  R  R  -  R',
  NOTE_PARTAGEE_LIRE: 'C  C  -  R  R  R  -  R',
  NOTE_PARTAGEE_ECRIRE: '-  -  -  -  -  R  -  -',
  NOTE_PRIVEE_LIRE: '-  -  -  R  R  R  -  R',
  NOTE_PRIVEE_ECRIRE: '-  -  -  -  -  N  -  -',
  EQUIPE_LIRE: 'C  C? -  -  -  -  -  -',
  EQUIPE_ECRIRE: 'C  -  -  -  -  -  -  -',
  GERANT_INVITER: '-  -  -  R  -  -  -  R',
  COMPTE_REINITIALISER: 'C  -  -  R  -  -  -  R',
  PARCOURS_ECRIRE: '-  -  -  R? R? -  -  R?',
  ADMINISTRATION_ECRIRE: '-  -  -  -  -  -  -  R',
  COMPTE_SIEGE_GERER: '-  -  -  -  -  -  -  R',
  FRANCHISE_LIRE: '-  -  -  R  R  R  -  R',
  FRANCHISE_GERER: '-  -  -  R  -  -  -  R',
  JOURNAL_OUVERTURES_LIRE: 'C  C  -  R  R  R  -  R',
  REGISTRE_LIRE: 'C  C  C  R  R  R  G  R',
  VERIFICATION_ECRIRE: 'C  C  C  R  -  -  -  R',
  VERIFICATION_ANNULER: 'C  C  -  -  -  -  -  -',
  VALIDITE_REGLER: '-  -  -  R  -  -  -  R',
  APPLICABILITE_GERER: '-  -  -  R  -  -  -  R',
};

const PORTEES = {
  R: 'RESEAU',
  C: 'CENTRE',
  G: 'REGION',
  A: 'ASSIGNE',
  S: 'SIENS',
  U: 'AUDIT',
  N: 'SIENNES',
} as const;

const REGION_A = 'region-a';
const REGION_B = 'region-b';
const CENTRE_1: CentreRef = { id: 'centre-1', regionId: REGION_A, type: 'FRANCHISE' };
const CENTRE_2: CentreRef = { id: 'centre-2', regionId: REGION_A, type: 'FRANCHISE' };
const SUCCURSALE_A: CentreRef = { id: 'succ-a', regionId: REGION_A, type: 'SUCCURSALE' };
const SUCCURSALE_B: CentreRef = { id: 'succ-b', regionId: REGION_B, type: 'SUCCURSALE' };

/** Construit un utilisateur ayant ce rôle. Les rôles par centre sont affectés à CENTRE_1 uniquement. */
function acteur(role: Role, extra: Partial<Acteur> = {}): Acteur {
  const base: Acteur = { id: `u-${role}`, actif: true, affectations: [] };
  if (role === 'GERANT' || role === 'RESPONSABLE' || role === 'COLLABORATEUR') {
    return { ...base, affectations: [{ centreId: CENTRE_1.id, role }], ...extra };
  }
  const regionId = role === 'DIRECTEUR_REGIONAL' ? REGION_A : null;
  return { ...base, roleGlobal: role, regionId, ...extra };
}

/** Cible « favorable » : toutes les conditions (assigné, siens, audit, siennes) sont remplies. */
function cibleFavorable(a: Acteur, centre: CentreRef): Cible {
  return { centre, assigneAActeur: true, deposePar: a.id, auditEnCours: true, auteurId: a.id };
}

describe('matrice 2.2 : transcription', () => {
  for (const action of ACTIONS) {
    it(`${action} correspond à la grille de la spec`, () => {
      const cases = GRILLE[action].trim().split(/\s+/);
      expect(cases).toHaveLength(ROLES.length);
      ROLES.forEach((role, i) => {
        const code = cases[i]!;
        const droit = MATRICE[action][role];
        if (code === '-') {
          expect(droit, `${action} / ${role}`).toBeUndefined();
        } else {
          expect(droit?.portee, `${action} / ${role}`).toBe(
            PORTEES[code[0] as keyof typeof PORTEES],
          );
          expect(droit?.aValider === true, `${action} / ${role} [?]`).toBe(code.endsWith('?'));
        }
      });
    });
  }
});

describe('droits par rôle, sur son propre périmètre', () => {
  for (const action of ACTIONS) {
    for (const role of ROLES) {
      const attendu = MATRICE[action][role] !== undefined;
      it(`${role} ${attendu ? 'peut' : 'ne peut pas'} ${action}`, () => {
        const a = acteur(role);
        const centre = role === 'DIRECTEUR_REGIONAL' ? SUCCURSALE_A : CENTRE_1;
        expect(peut(a, action, cibleFavorable(a, centre))).toBe(attendu);
      });
    }
  }
});

describe('jamais un autre centre', () => {
  for (const role of ROLES_CENTRE) {
    for (const action of ACTIONS) {
      it(`${role} affecté au centre 1 n'a aucun droit ${action} sur le centre 2`, () => {
        const a = acteur(role);
        // Seuls les droits « réseau » du siège pourraient passer ; un rôle de centre n'en a aucun.
        expect(peut(a, action, cibleFavorable(a, CENTRE_2))).toBe(false);
      });
    }
  }

  it('un gérant multi-centres voit ses deux centres et pas un troisième', () => {
    const gerant: Acteur = {
      id: 'g',
      actif: true,
      affectations: [
        { centreId: CENTRE_1.id, role: 'GERANT' },
        { centreId: CENTRE_2.id, role: 'GERANT' },
      ],
    };
    expect(peut(gerant, 'VUE_CENTRE', { centre: CENTRE_1 })).toBe(true);
    expect(peut(gerant, 'VUE_CENTRE', { centre: CENTRE_2 })).toBe(true);
    expect(peut(gerant, 'VUE_CENTRE', { centre: SUCCURSALE_A })).toBe(false);
    expect(perimetre(gerant, 'VUE_CENTRE')).toEqual({
      type: 'CENTRES',
      centreIds: [CENTRE_1.id, CENTRE_2.id],
      conditionnel: false,
    });
  });

  it('une affectation de collaborateur ne donne pas les droits de gérant sur un autre centre', () => {
    const a: Acteur = {
      id: 'x',
      actif: true,
      affectations: [
        { centreId: CENTRE_1.id, role: 'COLLABORATEUR' },
        { centreId: CENTRE_2.id, role: 'GERANT' },
      ],
    };
    expect(peut(a, 'EQUIPE_ECRIRE', { centre: CENTRE_1 })).toBe(false);
    expect(peut(a, 'EQUIPE_ECRIRE', { centre: CENTRE_2 })).toBe(true);
  });
});

describe('directeur régional', () => {
  const dir = acteur('DIRECTEUR_REGIONAL');
  it('voit les succursales de sa région', () => {
    expect(peut(dir, 'FICHE_CENTRE', { centre: SUCCURSALE_A })).toBe(true);
  });
  it('ne voit pas les succursales d’une autre région', () => {
    expect(peut(dir, 'FICHE_CENTRE', { centre: SUCCURSALE_B })).toBe(false);
  });
  it('ne voit pas les centres franchisés, même de sa région', () => {
    expect(peut(dir, 'FICHE_CENTRE', { centre: CENTRE_1 })).toBe(false);
  });
  it('sans région, il ne voit rien', () => {
    const sansRegion = acteur('DIRECTEUR_REGIONAL', { regionId: null });
    expect(peut(sansRegion, 'FICHE_CENTRE', { centre: SUCCURSALE_A })).toBe(false);
  });
  it('a pour périmètre sa région', () => {
    expect(perimetre(dir, 'FICHE_CENTRE')).toEqual({ type: 'REGION', regionId: REGION_A });
  });
});

describe('règles conditionnelles', () => {
  it('le collaborateur ne remplit que les tâches qui lui sont assignées', () => {
    const a = acteur('COLLABORATEUR');
    expect(peut(a, 'TACHE_REMPLIR', { centre: CENTRE_1, assigneAActeur: true })).toBe(true);
    expect(peut(a, 'TACHE_REMPLIR', { centre: CENTRE_1, assigneAActeur: false })).toBe(false);
    expect(peut(a, 'TACHE_REMPLIR', { centre: CENTRE_1 })).toBe(false);
  });

  it('le collaborateur ne voit que ses propres dépôts et jamais le score', () => {
    const a = acteur('COLLABORATEUR');
    expect(peut(a, 'FICHIERS_CENTRE_LIRE', { centre: CENTRE_1, deposePar: a.id })).toBe(true);
    expect(peut(a, 'FICHIERS_CENTRE_LIRE', { centre: CENTRE_1, deposePar: 'autre' })).toBe(false);
    expect(peut(a, 'SCORE_CENTRE', { centre: CENTRE_1 })).toBe(false);
    expect(peut(a, 'FICHIERS_RESEAU_LIRE', { centre: CENTRE_1 })).toBe(false);
  });

  it('le contrôleur n’ouvre les fichiers « Centre » que pendant un audit en cours', () => {
    const c = acteur('CONTROLEUR');
    expect(peut(c, 'FICHIERS_CENTRE_LIRE', { centre: CENTRE_1, auditEnCours: true })).toBe(true);
    expect(peut(c, 'FICHIERS_CENTRE_LIRE', { centre: CENTRE_1, auditEnCours: false })).toBe(false);
    expect(peut(c, 'FICHIERS_CENTRE_LIRE', { centre: CENTRE_1 })).toBe(false);
  });

  it('le siège qualité n’a jamais accès aux fichiers « Centre », même pendant un audit', () => {
    const s = acteur('SIEGE_QUALITE');
    expect(peut(s, 'FICHIERS_CENTRE_LIRE', { centre: CENTRE_1, auditEnCours: true })).toBe(false);
  });

  it('le contrôleur n’écrit que ses propres notes privées mais les lit toutes', () => {
    const c = acteur('CONTROLEUR');
    expect(peut(c, 'NOTE_PRIVEE_ECRIRE', { centre: CENTRE_1, auteurId: c.id })).toBe(true);
    expect(peut(c, 'NOTE_PRIVEE_ECRIRE', { centre: CENTRE_1, auteurId: 'autre' })).toBe(false);
    expect(peut(c, 'NOTE_PRIVEE_LIRE', { centre: CENTRE_1, auteurId: 'autre' })).toBe(true);
  });

  it('une note privée n’est jamais visible d’un rôle de centre', () => {
    for (const role of ROLES_CENTRE) {
      const a = acteur(role);
      expect(peut(a, 'NOTE_PRIVEE_LIRE', cibleFavorable(a, CENTRE_1))).toBe(false);
    }
  });
});

describe('cas généraux', () => {
  it('un utilisateur désactivé n’a aucun droit', () => {
    for (const role of ROLES) {
      const a = acteur(role, { actif: false });
      for (const action of ACTIONS) {
        expect(peut(a, action, cibleFavorable(a, CENTRE_1))).toBe(false);
      }
      expect(perimetre(a, 'VUE_CENTRE')).toEqual({ type: 'AUCUN' });
    }
  });

  it('un utilisateur sans rôle ni affectation n’a aucun droit', () => {
    const a: Acteur = { id: 'v', actif: true, affectations: [] };
    for (const action of ACTIONS) expect(peut(a, action)).toBe(false);
  });

  it('signale les décisions reposant sur une case [?]', () => {
    expect(decider(acteur('GERANT'), 'ACTION_ECRIRE', { centre: CENTRE_1 })).toEqual({
      autorise: true,
      aValider: true,
    });
    expect(decider(acteur('RESPONSABLE'), 'ACTION_ECRIRE', { centre: CENTRE_1 })).toEqual({
      autorise: true,
      aValider: false,
    });
  });

  it('le périmètre du réseau est « tous »', () => {
    expect(perimetre(acteur('SIEGE_QUALITE'), 'COCKPIT_RESEAU')).toEqual({
      type: 'TOUS',
      conditionnel: false,
    });
    expect(perimetre(acteur('CONTROLEUR'), 'FICHIERS_CENTRE_LIRE')).toEqual({
      type: 'TOUS',
      conditionnel: true,
    });
  });

  it('le périmètre est vide quand l’action est interdite', () => {
    expect(perimetre(acteur('GERANT'), 'COCKPIT_RESEAU')).toEqual({ type: 'AUCUN' });
  });
});
