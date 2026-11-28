import { z } from 'zod';
import type { Action, Prisma, PrismaClient } from '@/generated/prisma/client';
import { trouverCentre } from '../acces/centres';
import { clauseCentres } from '../acces/perimetre';
import { type Acteur, peut, perimetre } from '../droits';
import { journaliser } from '../journal';
import { notifier } from '../notifications/service';
import { TransitionActionInterdite, verifierTransitionAction } from './regles';

export class ErreurAction extends Error {}

const jourUtc = (d: Date) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** Gérant et responsable actifs d'un centre : destinataires par défaut des notifications du centre. */
export async function responsablesCentre(db: PrismaClient, centreId: string): Promise<string[]> {
  const a = await db.affectation.findMany({
    where: { centreId, role: { in: ['GERANT', 'RESPONSABLE'] }, utilisateur: { actif: true } },
    select: { utilisateurId: true },
  });
  return a.map((x) => x.utilisateurId);
}

async function destinataires(db: PrismaClient, a: Pick<Action, 'centreId' | 'responsableId'>) {
  return a.responsableId ? [a.responsableId] : responsablesCentre(db, a.centreId);
}

const Creation = z.object({
  centreId: z.string().uuid(),
  titre: z.string().trim().min(3).max(200),
  pourquoi: z.string().trim().max(1000).optional(),
  type: z.enum([
    'CONTROLE_EFFICACITE',
    'COMPTE_RENDU_MEDECIN',
    'RECLAMATION',
    'DEPOT_PREUVE',
    'AUTRE',
  ]),
  echeance: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  responsableId: z.string().uuid().optional().or(z.literal('')),
  dureeEstimeeMin: z.number().int().min(1).max(600).optional(),
  engagementId: z.string().uuid().optional().or(z.literal('')),
  dossierIds: z.array(z.string().uuid()).max(500).optional(),
});

export type EntreeAction = {
  centreId: string;
  titre: string;
  pourquoi?: string;
  type: string;
  echeance: string;
  responsableId?: string;
  dureeEstimeeMin?: number;
  engagementId?: string;
  dossierIds?: string[];
};

/** Crée une action pour un centre (siège, référent, contrôleur : droit `ACTION_ECRIRE`). Échéance, centre et libellé obligatoires. */
export async function creerAction(
  db: PrismaClient,
  acteur: Acteur,
  entree: EntreeAction,
  maintenant: Date = new Date(),
): Promise<Action> {
  const p = Creation.safeParse(entree);
  if (!p.success) throw new ErreurAction('Titre, type, échéance ou centre invalide.');
  const centre = await trouverCentre(db, acteur, 'ACTION_ECRIRE', p.data.centreId);
  if (!centre) throw new ErreurAction('Centre introuvable.');
  const echeance = new Date(`${p.data.echeance}T00:00:00.000Z`);
  if (Number.isNaN(echeance.getTime())) throw new ErreurAction('Échéance invalide.');
  if (echeance < jourUtc(maintenant)) throw new ErreurAction('L’échéance ne peut pas être passée.');
  const responsableId = p.data.responsableId || undefined;
  if (responsableId) {
    const aff = await db.affectation.findUnique({
      where: { utilisateurId_centreId: { utilisateurId: responsableId, centreId: centre.id } },
    });
    if (!aff) throw new ErreurAction('Le responsable doit appartenir à ce centre.');
  }
  const dossierIds = [...new Set(p.data.dossierIds ?? [])];
  if (dossierIds.length > 0) {
    const n = await db.dossier.count({ where: { id: { in: dossierIds }, centreId: centre.id } });
    if (n !== dossierIds.length) throw new ErreurAction('Un dossier n’appartient pas à ce centre.');
  }
  const action = await db.action.create({
    data: {
      centreId: centre.id,
      titre: p.data.titre,
      pourquoi: p.data.pourquoi ?? '',
      type: p.data.type,
      origine: 'MANUELLE',
      echeance,
      responsableId,
      dureeEstimeeMin: p.data.dureeEstimeeMin,
      engagementId: p.data.engagementId || undefined,
      creePar: acteur.id,
      dossiers: { create: dossierIds.map((dossierId) => ({ dossierId })) },
    },
  });
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'action.creee',
    entite: 'Action',
    entiteId: action.id,
    apres: {
      centreId: centre.id,
      type: p.data.type,
      echeance: p.data.echeance,
      dossiers: dossierIds.length,
    },
  });
  await notifierCreation(db, action);
  return action;
}

async function notifierCreation(db: PrismaClient, a: Action) {
  const quand = a.echeance.toLocaleDateString('fr-FR', { timeZone: 'UTC' });
  for (const id of await destinataires(db, a)) {
    await notifier(db, {
      utilisateurId: id,
      type: a.responsableId ? 'ACTION_ASSIGNEE' : 'ACTION_CREEE',
      titre: a.responsableId ? 'Une tâche vous est assignée' : 'Nouvelle tâche pour votre centre',
      message: `« ${a.titre} », à faire avant le ${quand}.`,
      lien: `/actions/${a.id}`,
    });
  }
}

/**
 * Crée ou met à jour l'action née d'un constat d'audit (une seule par constat). Appelée par le service d'audit,
 * déjà contrôlé : pas de droit d'acteur ici.
 */
export async function actionDepuisConstat(
  db: PrismaClient,
  d: {
    constatId: string;
    auditId: string;
    centreId: string;
    engagementId: string;
    titre: string;
    echeance: Date;
    acteurId: string;
  },
): Promise<void> {
  const existante = await db.action.findUnique({ where: { constatId: d.constatId } });
  if (existante) {
    if (existante.statut === 'CLOTUREE' || existante.statut === 'ANNULEE') return;
    await db.action.update({
      where: { id: existante.id },
      data: { titre: d.titre, echeance: d.echeance },
    });
    return;
  }
  const action = await db.action.create({
    data: {
      centreId: d.centreId,
      engagementId: d.engagementId,
      titre: d.titre,
      pourquoi: 'Point relevé pendant un audit.',
      origine: 'AUDIT',
      auditId: d.auditId,
      constatId: d.constatId,
      echeance: d.echeance,
      creePar: d.acteurId,
    },
  });
  await journaliser(db, {
    utilisateurId: d.acteurId,
    action: 'action.creee',
    entite: 'Action',
    entiteId: action.id,
    apres: { centreId: d.centreId, origine: 'AUDIT', auditId: d.auditId },
  });
  await notifierCreation(db, action);
}

/** Centres où l'acteur n'est que collaborateur : il n'y voit que les tâches qui lui sont assignées. */
function centresCollaborateur(acteur: Acteur): string[] {
  if (acteur.roleGlobal) return [];
  const roles = new Map<string, Set<string>>();
  for (const a of acteur.affectations) {
    roles.set(a.centreId, (roles.get(a.centreId) ?? new Set()).add(a.role));
  }
  return [...roles.entries()]
    .filter(([, r]) => r.size === 1 && r.has('COLLABORATEUR'))
    .map(([id]) => id);
}

function clauseLecture(acteur: Acteur): Prisma.ActionWhereInput {
  const collab = centresCollaborateur(acteur);
  const base: Prisma.ActionWhereInput = {
    centre: clauseCentres(perimetre(acteur, 'ACTION_LIRE')),
  };
  if (collab.length === 0) return base;
  return {
    AND: [base, { OR: [{ centreId: { notIn: collab } }, { responsableId: acteur.id }] }],
  };
}

/** Actions visibles par l'acteur, les plus proches de l'échéance d'abord. Le collaborateur ne voit que les siennes. */
export function listerActions(
  db: PrismaClient,
  acteur: Acteur,
  filtre: { statuts?: Action['statut'][]; centreId?: string } = {},
) {
  return db.action.findMany({
    where: {
      AND: [
        clauseLecture(acteur),
        filtre.statuts ? { statut: { in: filtre.statuts } } : {},
        filtre.centreId ? { centreId: filtre.centreId } : {},
      ],
    },
    include: {
      centre: { select: { nom: true } },
      responsable: { select: { prenom: true, nom: true } },
      _count: { select: { dossiers: true } },
    },
    orderBy: [{ echeance: 'asc' }],
    take: 300,
  });
}

export async function lireAction(db: PrismaClient, acteur: Acteur, id: string) {
  const action = await db.action.findFirst({
    where: { AND: [{ id }, clauseLecture(acteur)] },
    include: {
      centre: { select: { id: true, nom: true, regionId: true, type: true } },
      responsable: { select: { prenom: true, nom: true } },
      dossiers: { include: { dossier: { select: { id: true, code: true } } } },
      seances: true,
      preuves: {
        where: { supprimeLe: null },
        select: {
          id: true,
          titre: true,
          statut: true,
          visibilite: true,
          deposePar: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'asc' },
      },
    },
  });
  if (!action) return null;
  const ref = { id: action.centre.id, regionId: action.centre.regionId, type: action.centre.type };
  return peut(acteur, 'ACTION_LIRE', { centre: ref }) ? action : null;
}

/** L'acteur peut-il remplir cette action ? Gérant et responsable du centre, ou collaborateur assigné. */
export function peutRemplir(
  acteur: Acteur,
  a: {
    responsableId: string | null;
    centre: { id: string; regionId: string; type: 'FRANCHISE' | 'SUCCURSALE' };
  },
): boolean {
  return peut(acteur, 'TACHE_REMPLIR', {
    centre: a.centre,
    assigneAActeur: a.responsableId === acteur.id,
  });
}

async function changerStatut(
  db: PrismaClient,
  acteurId: string,
  a: { id: string; statut: Action['statut'] },
  vers: Action['statut'],
  extra: Prisma.ActionUpdateInput = {},
  contexte: Prisma.InputJsonObject = {},
) {
  try {
    verifierTransitionAction(a.statut, vers);
  } catch (e) {
    if (e instanceof TransitionActionInterdite) throw new ErreurAction(e.message);
    throw e;
  }
  await db.action.update({ where: { id: a.id }, data: { statut: vers, ...extra } });
  await journaliser(db, {
    utilisateurId: acteurId,
    action: 'action.statut',
    entite: 'Action',
    entiteId: a.id,
    avant: { statut: a.statut },
    apres: { statut: vers, ...contexte },
  });
}

/** Première saisie ou « Continuer plus tard » : Ouverte → En cours (sans effet si déjà en cours). */
export async function passerEnCours(db: PrismaClient, acteurId: string, actionId: string) {
  const a = await db.action.findUnique({ where: { id: actionId } });
  if (a?.statut === 'OUVERTE') await changerStatut(db, acteurId, a, 'EN_COURS');
}

/**
 * Valide l'action (→ Clôturée). Pour un contrôle d'efficacité portant sur des dossiers, chaque séance doit
 * être terminée (réalisée avec ses champs, ou non réalisée) avec la confirmation « aucun nom de patient ».
 */
export async function cloturerAction(
  db: PrismaClient,
  acteur: Acteur,
  actionId: string,
  maintenant: Date = new Date(),
): Promise<void> {
  const a = await lireAction(db, acteur, actionId);
  if (!a || !peutRemplir(acteur, a)) throw new ErreurAction('Action introuvable.');
  if (a.type === 'CONTROLE_EFFICACITE' && a.dossiers.length > 0) {
    const terminees = new Set(
      a.seances
        .filter((s) => s.statut === 'REALISEE' || s.statut === 'NON_REALISEE')
        .map((s) => s.dossierId),
    );
    const reste = a.dossiers.filter((d) => !terminees.has(d.dossierId)).length;
    if (reste > 0) throw new ErreurAction(`${reste} dossier(s) restent à saisir avant de valider.`);
  }
  await changerStatut(db, acteur.id, a, 'CLOTUREE', { clotureeLe: maintenant });
}

/** Annulation par le siège (rôle global avec le droit `ACTION_ECRIRE`). */
export async function annulerAction(db: PrismaClient, acteur: Acteur, actionId: string) {
  const a = await lireAction(db, acteur, actionId);
  if (
    !a ||
    !acteur.roleGlobal ||
    !peut(acteur, 'ACTION_ECRIRE', {
      centre: { id: a.centre.id, regionId: a.centre.regionId, type: a.centre.type },
    })
  ) {
    throw new ErreurAction('Action introuvable.');
  }
  await changerStatut(db, acteur.id, a, 'ANNULEE');
}

/** Réouverture d'une action clôturée par le siège qualité : motif obligatoire, responsable prévenu. */
export async function rouvrirAction(
  db: PrismaClient,
  acteur: Acteur,
  actionId: string,
  motif: string,
): Promise<void> {
  if (!peut(acteur, 'ACTION_ROUVRIR')) throw new ErreurAction('Action introuvable.');
  const m = motif.trim();
  if (m.length < 3) throw new ErreurAction('Indiquez le motif de la réouverture.');
  const a = await lireAction(db, acteur, actionId);
  if (!a) throw new ErreurAction('Action introuvable.');
  await changerStatut(
    db,
    acteur.id,
    a,
    'OUVERTE',
    { motifReouverture: m.slice(0, 500), clotureeLe: null },
    { motif: m.slice(0, 500) },
  );
  for (const id of await destinataires(db, a)) {
    await notifier(db, {
      utilisateurId: id,
      type: 'ACTION_ROUVERTE',
      titre: 'Une tâche est rouverte',
      message: `« ${a.titre} » a été rouverte : ${m.slice(0, 200)}`,
      lien: `/actions/${a.id}`,
    });
  }
}

/** Rappels de nuit : échéance dans 2 jours ou moins (une fois), puis retard (une fois). */
export async function envoyerRappels(db: PrismaClient, jour: Date = new Date()) {
  const j = jourUtc(jour);
  const dans2 = new Date(j.getTime() + 2 * 86_400_000);
  const ouvertes = await db.action.findMany({
    where: { statut: { in: ['OUVERTE', 'EN_COURS'] }, echeance: { lte: dans2 } },
  });
  let proches = 0;
  let retards = 0;
  for (const a of ouvertes) {
    const enRetard = a.echeance < j;
    if (enRetard) {
      if (a.dernierRappel && a.dernierRappel > a.echeance) continue;
    } else if (a.dernierRappel) continue;
    for (const id of await destinataires(db, a)) {
      await notifier(db, {
        utilisateurId: id,
        type: enRetard ? 'ACTION_RETARD' : 'ACTION_ECHEANCE',
        titre: enRetard ? 'Tâche en retard' : 'Échéance proche',
        message: `« ${a.titre} » ${enRetard ? 'est en retard' : 'arrive à échéance'} (${a.echeance.toLocaleDateString('fr-FR', { timeZone: 'UTC' })}).`,
        lien: `/actions/${a.id}`,
      });
    }
    await db.action.update({ where: { id: a.id }, data: { dernierRappel: j } });
    if (enRetard) retards++;
    else proches++;
  }
  return { proches, retards };
}
