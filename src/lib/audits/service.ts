import { z } from 'zod';
import type { Audit, PrismaClient } from '@/generated/prisma/client';
import { trouverCentre } from '../acces/centres';
import { actionDepuisConstat } from '../actions/service';
import { type DepsDocuments, deposerDocument } from '../documents/service';
import { clauseCentres } from '../acces/perimetre';
import type { Acteur } from '../droits';
import { peut, perimetre } from '../droits';
import { journaliser } from '../journal';
import { synchroniserEtape } from '../parcours/service';
import { notifier } from '../notifications/service';
import { seuilsDepuisParametres } from '../referentiel/bareme';
import {
  constatDepuisScore,
  POINTS_EFFICACITE,
  POINTS_GENERIQUE,
  TransitionAuditInterdite,
  verifierTransition,
} from './regles';

export class ErreurAudit extends Error {}

const jourUtc = (d: Date) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** Crée les points de contrôle manquants (idempotent). Liste provisoire, à valider avec la direction qualité. */
export async function assurerPointsAudit(db: PrismaClient): Promise<void> {
  const engagements = await db.engagement.findMany({
    select: { id: true, libelle: true, pointsAudit: { select: { id: true } } },
  });
  for (const e of engagements) {
    if (e.pointsAudit.length > 0) continue;
    const libelles = /efficacit/i.test(e.libelle) ? POINTS_EFFICACITE : [POINTS_GENERIQUE];
    await db.pointAudit.createMany({
      data: libelles.map((libelle, i) => ({ engagementId: e.id, libelle, ordre: i + 1 })),
      skipDuplicates: true,
    });
  }
}

async function destinatairesCentre(db: PrismaClient, centreId: string): Promise<string[]> {
  const a = await db.affectation.findMany({
    where: { centreId, role: { in: ['GERANT', 'RESPONSABLE'] }, utilisateur: { actif: true } },
    select: { utilisateurId: true },
  });
  return a.map((x) => x.utilisateurId);
}

const Planification = z.object({
  centreId: z.string().uuid(),
  type: z.enum(['PROGRAMME', 'CIBLE']),
  dateAudit: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  controleurId: z.string().uuid(),
});

/**
 * Audit ciblé automatique après une escalade (SPEC 4.5) : date à J+21 (échéance de 30 jours moins une marge,
 * hypothèse à valider), contrôleur actif le moins chargé. Sans effet s'il n'y a aucun contrôleur ou si un audit est
 * déjà ouvert pour le centre. Le créateur enregistré est le contrôleur lui-même (traitement automatique).
 */
export async function planifierAuditCibleAuto(
  db: PrismaClient,
  centreId: string,
  jour: Date,
): Promise<Audit | null> {
  const ouvert = await db.audit.findFirst({
    where: { centreId, statut: { in: ['PLANIFIE', 'EN_COURS'] } },
    select: { id: true },
  });
  if (ouvert) return null;
  const controleurs = await db.utilisateur.findMany({
    where: { roleGlobal: 'CONTROLEUR', actif: true },
    select: {
      id: true,
      _count: {
        select: { auditsControles: { where: { statut: { in: ['PLANIFIE', 'EN_COURS'] } } } },
      },
    },
  });
  if (controleurs.length === 0) return null;
  controleurs.sort(
    (a, b) => a._count.auditsControles - b._count.auditsControles || a.id.localeCompare(b.id),
  );
  const controleur = controleurs[0]!;
  const centre = await db.centre.findUnique({ where: { id: centreId }, select: { nom: true } });
  if (!centre) return null;
  const date = new Date(jourUtc(jour).getTime() + 21 * 86_400_000);
  const audit = await db.audit.create({
    data: {
      centreId,
      type: 'CIBLE',
      dateAudit: date,
      controleurId: controleur.id,
      creePar: controleur.id,
    },
  });
  await journaliser(db, {
    utilisateurId: null,
    action: 'audit.planifie',
    entite: 'Audit',
    entiteId: audit.id,
    apres: { centreId, type: 'CIBLE', automatique: true, controleurId: controleur.id },
  });
  const quand = date.toLocaleDateString('fr-FR', { timeZone: 'UTC' });
  for (const id of await destinatairesCentre(db, centreId)) {
    await notifier(db, {
      utilisateurId: id,
      type: 'AUDIT_PLANIFIE',
      titre: 'Audit planifié',
      message: `Un audit de votre centre est prévu le ${quand}.`,
      lien: `/audits/${audit.id}`,
    });
  }
  await notifier(db, {
    utilisateurId: controleur.id,
    type: 'AUDIT_PLANIFIE',
    titre: 'Audit à mener',
    message: `Un audit ciblé vous est assigné le ${quand} (${centre.nom}).`,
    lien: `/audits/${audit.id}`,
  });
  return audit;
}

/** Planifie un audit : droit `AUDIT_PLANIFIER`, un seul audit ouvert par centre, contrôleur actif. Notifie centre et contrôleur. */
export async function planifierAudit(
  db: PrismaClient,
  acteur: Acteur,
  entree: { centreId: string; type: string; dateAudit: string; controleurId: string },
  maintenant: Date = new Date(),
): Promise<Audit> {
  const p = Planification.safeParse(entree);
  if (!p.success) throw new ErreurAudit('Centre, type, date ou contrôleur invalide.');
  const centre = await trouverCentre(db, acteur, 'AUDIT_PLANIFIER', p.data.centreId);
  if (!centre) throw new ErreurAudit('Centre introuvable.');
  const date = new Date(`${p.data.dateAudit}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new ErreurAudit('Date invalide.');
  if (date < jourUtc(maintenant))
    throw new ErreurAudit('La date de l’audit ne peut pas être passée.');
  const controleur = await db.utilisateur.findFirst({
    where: { id: p.data.controleurId, roleGlobal: 'CONTROLEUR', actif: true },
    select: { id: true },
  });
  if (!controleur) throw new ErreurAudit('Contrôleur introuvable ou inactif.');
  const ouvert = await db.audit.findFirst({
    where: { centreId: centre.id, statut: { in: ['PLANIFIE', 'EN_COURS'] } },
    select: { id: true },
  });
  if (ouvert) throw new ErreurAudit('Un audit est déjà planifié ou en cours pour ce centre.');

  const audit = await db.audit.create({
    data: {
      centreId: centre.id,
      type: p.data.type,
      dateAudit: date,
      controleurId: controleur.id,
      creePar: acteur.id,
    },
  });
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'audit.planifie',
    entite: 'Audit',
    entiteId: audit.id,
    apres: {
      centreId: centre.id,
      type: p.data.type,
      dateAudit: p.data.dateAudit,
      controleurId: controleur.id,
    },
  });
  const lien = `/audits/${audit.id}`;
  const quand = date.toLocaleDateString('fr-FR', { timeZone: 'UTC' });
  for (const id of await destinatairesCentre(db, centre.id)) {
    await notifier(db, {
      utilisateurId: id,
      type: 'AUDIT_PLANIFIE',
      titre: 'Audit planifié',
      message: `Un audit de votre centre est prévu le ${quand}.`,
      lien,
    });
  }
  await notifier(db, {
    utilisateurId: controleur.id,
    type: 'AUDIT_PLANIFIE',
    titre: 'Audit à mener',
    message: `Un audit vous est assigné le ${quand} (${centre.nom}).`,
    lien,
  });
  return audit;
}

async function chargerPourControleur(db: PrismaClient, acteur: Acteur, auditId: string) {
  // Droit général, puis audit assigné à cet acteur : un contrôleur ne mène que ses audits.
  if (!peut(acteur, 'AUDIT_MENER')) throw new ErreurAudit('Audit introuvable.');
  const audit = await db.audit.findFirst({
    where: { id: auditId, controleurId: acteur.id },
    include: { centre: true },
  });
  if (!audit) throw new ErreurAudit('Audit introuvable.');
  return audit;
}

async function changerStatut(
  db: PrismaClient,
  acteurId: string,
  audit: { id: string; statut: Audit['statut'] },
  vers: Audit['statut'],
  donnees: Partial<Pick<Audit, 'ouvertLe' | 'clotureLe'>> = {},
) {
  try {
    verifierTransition(audit.statut, vers);
  } catch (e) {
    if (e instanceof TransitionAuditInterdite) throw new ErreurAudit(e.message);
    throw e;
  }
  await db.audit.update({ where: { id: audit.id }, data: { statut: vers, ...donnees } });
  await journaliser(db, {
    utilisateurId: acteurId,
    action: 'audit.statut',
    entite: 'Audit',
    entiteId: audit.id,
    avant: { statut: audit.statut },
    apres: { statut: vers },
  });
}

/** Dernier score par engagement pour un centre. */
async function derniersScores(db: PrismaClient, centreId: string): Promise<Map<string, number>> {
  const lignes = await db.score.findMany({
    where: { centreId, engagementId: { not: null } },
    orderBy: { jour: 'desc' },
    select: { engagementId: true, valeurPct: true },
  });
  const m = new Map<string, number>();
  for (const l of lignes) if (!m.has(l.engagementId!)) m.set(l.engagementId!, Number(l.valeurPct));
  return m;
}

/**
 * Ouvre l'audit (Planifié → En cours) : le contrôleur assigné lit alors les fichiers « Centre » du centre.
 * Crée un constat par point, pré-rempli depuis les scores. Possible à partir du jour de l'audit.
 */
export async function ouvrirAudit(
  db: PrismaClient,
  acteur: Acteur,
  auditId: string,
  maintenant: Date = new Date(),
): Promise<void> {
  const audit = await chargerPourControleur(db, acteur, auditId);
  if (audit.dateAudit > jourUtc(maintenant)) {
    throw new ErreurAudit('L’audit ne peut pas être ouvert avant sa date.');
  }
  await changerStatut(db, acteur.id, audit, 'EN_COURS', { ouvertLe: maintenant });
  if (audit.type === 'PROGRAMME') {
    await synchroniserEtape(
      db,
      audit.centreId,
      'AUDIT_SUR_SITE',
      'EN_COURS',
      audit.dateAudit,
      maintenant,
    );
  }
  await assurerPointsAudit(db);
  const [points, scores, params] = await Promise.all([
    db.pointAudit.findMany({ where: { actif: true } }),
    derniersScores(db, audit.centreId),
    db.parametre.findMany(),
  ]);
  const seuils = seuilsDepuisParametres(params);
  await db.constat.createMany({
    data: points.map((pt) => {
      const c = constatDepuisScore(scores.get(pt.engagementId) ?? null, seuils);
      return { auditId: audit.id, pointAuditId: pt.id, statut: c.statut, preRempliPar: c.origine };
    }),
    skipDuplicates: true,
  });
  for (const id of await destinatairesCentre(db, audit.centreId)) {
    await notifier(db, {
      utilisateurId: id,
      type: 'AUDIT_OUVERT',
      titre: 'Audit ouvert',
      message: 'Le contrôleur peut consulter les fichiers de votre centre pendant l’audit.',
      lien: `/audits/${audit.id}`,
    });
  }
}

/** Clôture l'audit (En cours → Clôturé) : l'accès du contrôleur aux fichiers se ferme aussitôt. Rappelle les points non traités. */
export async function cloturerAudit(
  db: PrismaClient,
  acteur: Acteur,
  auditId: string,
  maintenant: Date = new Date(),
): Promise<{ nonTraites: number }> {
  const audit = await chargerPourControleur(db, acteur, auditId);
  await changerStatut(db, acteur.id, audit, 'CLOTURE', { clotureLe: maintenant });
  if (audit.type === 'PROGRAMME') {
    await synchroniserEtape(
      db,
      audit.centreId,
      'AUDIT_SUR_SITE',
      'FAIT',
      jourUtc(maintenant),
      maintenant,
    );
  }
  const nonTraites = await db.constat.count({ where: { auditId: audit.id, statut: 'A_TRAITER' } });
  const rappel = nonTraites > 0 ? ` ${nonTraites} point(s) n’ont pas été traités.` : '';
  for (const id of await destinatairesCentre(db, audit.centreId)) {
    await notifier(db, {
      utilisateurId: id,
      type: 'AUDIT_CLOTURE',
      titre: 'Audit clôturé',
      message: `L’audit de votre centre est clôturé ; l’accès du contrôleur est fermé.${rappel}`,
      lien: `/audits/${audit.id}`,
    });
  }
  return { nonTraites };
}

/** Annule un audit planifié (droit `AUDIT_PLANIFIER`). */
export async function annulerAudit(
  db: PrismaClient,
  acteur: Acteur,
  auditId: string,
): Promise<void> {
  const audit = await db.audit.findUnique({ where: { id: auditId } });
  const centre = audit ? await trouverCentre(db, acteur, 'AUDIT_PLANIFIER', audit.centreId) : null;
  if (!audit || !centre) throw new ErreurAudit('Audit introuvable.');
  await changerStatut(db, acteur.id, audit, 'ANNULE');
  for (const id of [...(await destinatairesCentre(db, centre.id)), audit.controleurId]) {
    await notifier(db, {
      utilisateurId: id,
      type: 'AUDIT_ANNULE',
      titre: 'Audit annulé',
      message: 'Un audit planifié a été annulé.',
      lien: `/audits/${audit.id}`,
    });
  }
}

/**
 * Change le contrôleur d'un audit encore planifié (droit `AUDIT_PLANIFIER`). Décision du client : aucune
 * notification, ni à l'ancien ni au nouveau contrôleur ; le changement est seulement écrit au journal.
 */
export async function changerControleurAudit(
  db: PrismaClient,
  acteur: Acteur,
  auditId: string,
  controleurId: string,
): Promise<void> {
  const audit = await db.audit.findUnique({ where: { id: auditId } });
  const centre = audit ? await trouverCentre(db, acteur, 'AUDIT_PLANIFIER', audit.centreId) : null;
  if (!audit || !centre) throw new ErreurAudit('Audit introuvable.');
  if (audit.statut !== 'PLANIFIE') {
    throw new ErreurAudit('Le contrôleur ne peut être changé que sur un audit planifié.');
  }
  const controleur = await db.utilisateur.findFirst({
    where: { id: controleurId, roleGlobal: 'CONTROLEUR', actif: true },
    select: { id: true },
  });
  if (!controleur) throw new ErreurAudit('Contrôleur introuvable ou inactif.');
  if (controleur.id === audit.controleurId) return;
  await db.audit.update({ where: { id: audit.id }, data: { controleurId: controleur.id } });
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'audit.controleur_change',
    entite: 'Audit',
    entiteId: audit.id,
    avant: { controleurId: audit.controleurId },
    apres: { controleurId: controleur.id },
  });
}

/** Audits visibles par l'acteur (droit `AUDIT_LIRE`, restreint à son périmètre de centres), du plus proche au plus lointain. */
export async function listerAudits(db: PrismaClient, acteur: Acteur) {
  return db.audit.findMany({
    where: { centre: clauseCentres(perimetre(acteur, 'AUDIT_LIRE')) },
    include: {
      centre: { select: { nom: true, ville: true, type: true } },
      controleur: { select: { prenom: true, nom: true } },
    },
    orderBy: [{ dateAudit: 'desc' }],
    take: 200,
  });
}

const SaisieConstat = z.object({
  statut: z.enum(['CONFORME', 'A_SURVEILLER', 'ECART']),
  tacheLibelle: z.string().trim().max(300).optional(),
  tacheEcheance: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal('')),
});

async function auditEnCours(db: PrismaClient, acteur: Acteur, auditId: string) {
  const audit = await chargerPourControleur(db, acteur, auditId);
  if (audit.statut !== 'EN_COURS') throw new ErreurAudit('L’audit n’est pas en cours.');
  return audit;
}

/** Le contrôleur confirme ou corrige un point (Conforme, À surveiller, Écart), avec une tâche facultative pour le centre. */
export async function confirmerConstat(
  db: PrismaClient,
  acteur: Acteur,
  auditId: string,
  pointAuditId: string,
  saisie: { statut: string; tacheLibelle?: string; tacheEcheance?: string },
  maintenant: Date = new Date(),
): Promise<void> {
  const audit = await auditEnCours(db, acteur, auditId);
  const p = SaisieConstat.safeParse(saisie);
  if (!p.success) throw new ErreurAudit('Statut ou tâche invalide.');
  const constat = await db.constat.findUnique({
    where: { auditId_pointAuditId: { auditId: audit.id, pointAuditId } },
  });
  if (!constat) throw new ErreurAudit('Point introuvable.');
  const echeance = p.data.tacheEcheance ? new Date(`${p.data.tacheEcheance}T00:00:00.000Z`) : null;
  if (echeance && Number.isNaN(echeance.getTime())) throw new ErreurAudit('Échéance invalide.');
  const libelle = p.data.tacheLibelle || null;
  if (echeance && !libelle) throw new ErreurAudit('Décrivez la tâche pour le centre.');
  if (libelle && !echeance) throw new ErreurAudit('Indiquez l’échéance de la tâche.');
  await db.constat.update({
    where: { id: constat.id },
    data: {
      statut: p.data.statut,
      confirmePar: acteur.id,
      confirmeLe: maintenant,
      tacheLibelle: libelle,
      tacheEcheance: libelle ? echeance : null,
    },
  });
  if (libelle && echeance) {
    const point = await db.pointAudit.findUniqueOrThrow({
      where: { id: pointAuditId },
      select: { engagementId: true },
    });
    await actionDepuisConstat(db, {
      constatId: constat.id,
      auditId: audit.id,
      centreId: audit.centreId,
      engagementId: point.engagementId,
      titre: libelle,
      echeance,
      acteurId: acteur.id,
    });
  }
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'audit.constat',
    entite: 'Audit',
    entiteId: audit.id,
    avant: { pointAuditId, statut: constat.statut },
    apres: { pointAuditId, statut: p.data.statut, tache: !!libelle },
  });
}

const SaisieNote = z.object({
  engagementId: z.string().uuid(),
  texte: z.string().trim().min(1).max(2000),
  visibilite: z.enum(['PARTAGEE', 'PRIVEE_QUALITE']),
});

/** Ajoute une note à un engagement. Partagée : visible du centre comme « point à corriger ». Privée : jamais visible du centre. */
export async function ajouterNote(
  db: PrismaClient,
  acteur: Acteur,
  auditId: string,
  saisie: { engagementId: string; texte: string; visibilite: string },
): Promise<void> {
  const audit = await auditEnCours(db, acteur, auditId);
  const p = SaisieNote.safeParse(saisie);
  if (!p.success) throw new ErreurAudit('Note vide, trop longue ou invalide.');
  const action = p.data.visibilite === 'PARTAGEE' ? 'NOTE_PARTAGEE_ECRIRE' : 'NOTE_PRIVEE_ECRIRE';
  if (!peut(acteur, action, { auteurId: acteur.id })) throw new ErreurAudit('Droit insuffisant.');
  const engagement = await db.engagement.findUnique({
    where: { id: p.data.engagementId },
    select: { id: true },
  });
  if (!engagement) throw new ErreurAudit('Engagement introuvable.');
  const note = await db.noteAudit.create({
    data: {
      auditId: audit.id,
      engagementId: engagement.id,
      auteurId: acteur.id,
      texte: p.data.texte,
      visibilite: p.data.visibilite,
    },
  });
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'audit.note',
    entite: 'Audit',
    entiteId: audit.id,
    apres: { noteId: note.id, visibilite: p.data.visibilite },
  });
}

/**
 * Lecture d'un audit pour un acteur. Les notes privées et les constats détaillés ne sortent que
 * pour ceux qui y ont droit : le centre ne reçoit que l'audit et les notes partagées.
 */
export async function lireAudit(db: PrismaClient, acteur: Acteur, auditId: string) {
  const audit = await db.audit.findFirst({
    where: { id: auditId, centre: clauseCentres(perimetre(acteur, 'AUDIT_LIRE')) },
    include: {
      centre: { select: { id: true, nom: true, ville: true, type: true, regionId: true } },
      controleur: { select: { prenom: true, nom: true } },
    },
  });
  if (!audit) return null;
  const ref = { id: audit.centre.id, regionId: audit.centre.regionId, type: audit.centre.type };
  if (!peut(acteur, 'AUDIT_LIRE', { centre: ref })) return null;
  const voitPrivees = peut(acteur, 'NOTE_PRIVEE_LIRE', { centre: ref });
  const voitPartagees = peut(acteur, 'NOTE_PARTAGEE_LIRE', { centre: ref });
  const detail = acteur.roleGlobal !== undefined && acteur.roleGlobal !== null;
  const [notes, constats] = await Promise.all([
    db.noteAudit.findMany({
      where: {
        auditId: audit.id,
        visibilite: {
          in: [
            ...(voitPartagees ? ['PARTAGEE' as const] : []),
            ...(voitPrivees ? ['PRIVEE_QUALITE' as const] : []),
          ],
        },
      },
      orderBy: { creeLe: 'asc' },
    }),
    detail
      ? db.constat.findMany({
          where: { auditId: audit.id },
          include: {
            pointAudit: {
              include: { engagement: { select: { id: true, libelle: true, ordre: true } } },
            },
          },
        })
      : [],
  ]);
  return { audit, notes, constats };
}

/**
 * Rattache le rapport d'audit : un document du centre, déjà déposé (une fois l'audit commencé).
 * Droit : le contrôleur de l'audit ou la qualité du siège. Le document devient de type « Rapport » ;
 * l'étape « Rapport » du parcours de certification passe à faite pour un audit programmé.
 */
export async function rattacherRapport(
  db: PrismaClient,
  acteur: Acteur,
  auditId: string,
  documentId: string,
  maintenant: Date = new Date(),
): Promise<void> {
  const audit = await db.audit.findUnique({ where: { id: auditId } });
  if (!audit) throw new ErreurAudit('Audit introuvable.');
  const estControleur = peut(acteur, 'AUDIT_MENER') && audit.controleurId === acteur.id;
  const estQualite = !!(await trouverCentre(db, acteur, 'AUDIT_PLANIFIER', audit.centreId));
  if (!estControleur && !estQualite) throw new ErreurAudit('Audit introuvable.');
  if (audit.statut !== 'EN_COURS' && audit.statut !== 'CLOTURE') {
    throw new ErreurAudit('Le rapport se rattache à un audit en cours ou clôturé.');
  }
  const doc = await db.document.findFirst({
    where: { id: documentId, centreId: audit.centreId, supprimeLe: null },
    select: { id: true },
  });
  if (!doc) throw new ErreurAudit('Document introuvable pour ce centre.');
  await db.$transaction([
    db.document.update({ where: { id: doc.id }, data: { type: 'RAPPORT' } }),
    db.audit.update({ where: { id: audit.id }, data: { rapportDocumentId: doc.id } }),
  ]);
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'audit.rapport',
    entite: 'Audit',
    entiteId: audit.id,
    apres: { documentId: doc.id },
  });
  if (audit.type === 'PROGRAMME') {
    await synchroniserEtape(db, audit.centreId, 'RAPPORT', 'FAIT', jourUtc(maintenant), maintenant);
  }
}

/**
 * Dépose le rapport d'audit directement (un fichier) puis le rattache à l'audit. Droit : le contrôleur de l'audit ou la
 * qualité du siège, audit en cours ou clôturé. Le document déposé est visible du centre (visibilité « Centre »).
 */
export async function deposerRapportAudit(
  deps: DepsDocuments,
  acteur: Acteur,
  auditId: string,
  fichier: { nomFichier: string; contenu: Buffer; titre?: string },
  maintenant: Date = new Date(),
): Promise<{ documentId: string }> {
  const { db } = deps;
  const audit = await db.audit.findUnique({ where: { id: auditId } });
  if (!audit) throw new ErreurAudit('Audit introuvable.');
  const estControleur = peut(acteur, 'AUDIT_MENER') && audit.controleurId === acteur.id;
  const estQualite = !!(await trouverCentre(db, acteur, 'AUDIT_PLANIFIER', audit.centreId));
  if (!estControleur && !estQualite) throw new ErreurAudit('Audit introuvable.');
  if (audit.statut !== 'EN_COURS' && audit.statut !== 'CLOTURE') {
    throw new ErreurAudit('Le rapport se dépose sur un audit en cours ou clôturé.');
  }
  const r = await deposerDocument(deps, acteur, {
    centreId: audit.centreId,
    nomFichier: fichier.nomFichier,
    contenu: fichier.contenu,
    titre:
      fichier.titre?.trim() || `Rapport d’audit du ${audit.dateAudit.toISOString().slice(0, 10)}`,
    autoriseParAudit: true,
  });
  await rattacherRapport(db, acteur, auditId, r.documentId, maintenant);
  return { documentId: r.documentId };
}
