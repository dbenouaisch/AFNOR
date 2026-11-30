import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Prisma, PrismaClient } from '@/generated/prisma/client';
import { trouverCentre } from '../acces/centres';
import { type Acteur, peut } from '../droits';
import { journaliser } from '../journal';
import type { StorageService } from '../stockage';
import { cleDocument } from '../stockage/cles';
import type { Antivirus } from './antivirus';
import { auditEnCoursPour } from '../audits/acces';
import { canAccessDocument, contexteOuverture, type ContexteLecture } from './droits';
import { detecterFormatPreuve, TAILLE_MAX_PREUVE } from './format';
import {
  apresEnvoiAuSiege,
  apresNouvelleVersion,
  apresRefus,
  apresValidation,
  TransitionInterdite,
} from './statuts';

export type CodeErreurDocument =
  | 'INTROUVABLE'
  | 'DROIT_REFUSE'
  | 'DONNEES_INVALIDES'
  | 'FORMAT_REFUSE'
  | 'TROP_VOLUMINEUX'
  | 'VIRUS'
  | 'TRANSITION_INTERDITE';

export class ErreurDocument extends Error {
  constructor(
    readonly code: CodeErreurDocument,
    message: string,
  ) {
    super(message);
  }
}

export interface DepsDocuments {
  db: PrismaClient;
  stockage: StorageService;
  antivirus: Antivirus;
  /** `dev`, `test` ou `prod` : segment de la clé de stockage (SPEC 6.3). */
  espace: string;
}

const DepotSchema = z.object({
  titre: z.string().trim().min(1, 'Donnez un titre au document.').max(160),
  engagementId: z.uuid().optional(),
  echeance: z.coerce.date().optional(),
  documentId: z.uuid().optional(),
  visibilite: z.enum(['CENTRE', 'PRIVE_QUALITE']).default('CENTRE'),
});

export interface DepotEntree {
  centreId: string;
  nomFichier: string;
  contenu: Buffer;
  titre?: string;
  engagementId?: string;
  echeance?: string;
  /** Présent : nouvelle version de ce document ; absent : nouveau document. */
  documentId?: string;
  /** `PRIVE_QUALITE` : réservé aux rôles de la qualité (siège, référent, administrateur). */
  visibilite?: 'CENTRE' | 'PRIVE_QUALITE';
  /** Tâche à laquelle la preuve est jointe : un collaborateur assigné à cette tâche peut alors déposer. */
  actionId?: string;
  /**
   * Usage interne uniquement (jamais lu depuis une requête) : dépôt du rapport d'audit par son contrôleur, dont le droit
   * a déjà été vérifié par `deposerRapportAudit`. Remplace le droit `FICHIER_DEPOSER`.
   */
  autoriseParAudit?: boolean;
}

const lectureDroits = (d: {
  centre: { id: string; regionId: string; type: 'FRANCHISE' | 'SUCCURSALE' };
  visibilite: 'CENTRE' | 'RESEAU_QUALITE' | 'PRIVE_QUALITE';
  deposePar: string;
  engagementId?: string | null;
}) => d;

/** Dépose un fichier : nouveau document ou nouvelle version. Écrit les octets, puis la base ; nettoie si la base échoue. */
export async function deposerDocument(deps: DepsDocuments, acteur: Acteur, entree: DepotEntree) {
  const { db, stockage } = deps;
  const actionLiee = entree.actionId
    ? await db.action.findFirst({
        where: {
          id: entree.actionId,
          centreId: entree.centreId,
          statut: { in: ['OUVERTE', 'EN_COURS'] },
        },
        select: { id: true, responsableId: true },
      })
    : null;
  if (entree.actionId && !actionLiee) {
    throw new ErreurDocument('INTROUVABLE', 'Tâche introuvable ou terminée.');
  }
  const assignee = !!actionLiee && actionLiee.responsableId === acteur.id;
  const centre = entree.autoriseParAudit
    ? await db.centre.findUnique({ where: { id: entree.centreId } })
    : await trouverCentre(db, acteur, 'FICHIER_DEPOSER', entree.centreId, {
        assigneAActeur: assignee,
      });
  if (!centre) throw new ErreurDocument('INTROUVABLE', 'Centre introuvable.');

  const p = DepotSchema.safeParse({
    titre: entree.titre ?? entree.nomFichier.replace(/\.[^.]+$/, ''),
    engagementId: entree.engagementId || undefined,
    echeance: entree.echeance || undefined,
    documentId: entree.documentId || undefined,
    visibilite: entree.visibilite,
  });
  if (!p.success)
    throw new ErreurDocument(
      'DONNEES_INVALIDES',
      p.error.issues[0]?.message ?? 'Données invalides.',
    );

  if (
    p.data.visibilite === 'PRIVE_QUALITE' &&
    !canAccessDocument(acteur, { centre, visibilite: 'PRIVE_QUALITE', deposePar: acteur.id })
  ) {
    throw new ErreurDocument('DROIT_REFUSE', 'Visibilité réservée à la qualité.');
  }
  if (entree.contenu.length === 0)
    throw new ErreurDocument('FORMAT_REFUSE', 'Le fichier est vide.');
  if (entree.contenu.length > TAILLE_MAX_PREUVE)
    throw new ErreurDocument('TROP_VOLUMINEUX', 'Fichier trop volumineux (25 Mo maximum).');
  const format = detecterFormatPreuve(entree.contenu, entree.nomFichier);
  if (!format) {
    throw new ErreurDocument(
      'FORMAT_REFUSE',
      'Format non accepté. Formats admis : PDF, PNG, JPG, DOCX, XLSX, CSV.',
    );
  }
  const scan = await deps.antivirus.analyser(entree.contenu);
  if (!scan.sain)
    throw new ErreurDocument('VIRUS', scan.motif ?? 'Fichier refusé par l’antivirus.');

  if (
    p.data.engagementId &&
    !(await db.engagement.findUnique({ where: { id: p.data.engagementId } }))
  ) {
    throw new ErreurDocument('DONNEES_INVALIDES', 'Engagement inconnu.');
  }

  // Nouvelle version : le document doit appartenir à ce centre, être lisible et accepter une nouvelle version.
  let existant: Awaited<ReturnType<typeof db.document.findFirst>> = null;
  let numero = 1;
  if (p.data.documentId) {
    existant = await db.document.findFirst({
      where: { id: p.data.documentId, centreId: centre.id, supprimeLe: null },
      include: { versions: { select: { numero: true } } },
    });
    if (!existant) throw new ErreurDocument('INTROUVABLE', 'Document introuvable.');
    if (
      !canAccessDocument(
        acteur,
        lectureDroits({
          centre,
          visibilite: existant.visibilite,
          deposePar: existant.deposePar,
          engagementId: existant.engagementId,
        }),
      )
    ) {
      throw new ErreurDocument('INTROUVABLE', 'Document introuvable.');
    }
    numero =
      Math.max(
        ...(existant as unknown as { versions: { numero: number }[] }).versions.map(
          (v) => v.numero,
        ),
      ) + 1;
    try {
      apresNouvelleVersion({ statut: existant.statut, visibilite: existant.visibilite });
    } catch (e) {
      if (e instanceof TransitionInterdite)
        throw new ErreurDocument('TRANSITION_INTERDITE', e.message);
      throw e;
    }
  }

  const documentId = existant?.id ?? randomUUID();
  const cle = cleDocument(deps.espace, centre.id, documentId, numero);
  const sha256 = createHash('sha256').update(entree.contenu).digest('hex');
  await stockage.put(cle, entree.contenu, {
    size: entree.contenu.length,
    contentType: format.typeMime,
    sha256,
  });

  try {
    const version = await db.$transaction(async (tx) => {
      if (existant) {
        await tx.document.update({
          where: { id: documentId },
          data: { statut: 'BROUILLON', visibilite: 'CENTRE', motifRefus: null, envoyeLe: null },
        });
      } else {
        await tx.document.create({
          data: {
            id: documentId,
            centreId: centre.id,
            titre: p.data.titre,
            engagementId: p.data.engagementId,
            echeance: p.data.echeance,
            visibilite: p.data.visibilite,
            actionId: actionLiee?.id,
            deposePar: acteur.id,
          },
        });
      }
      return tx.documentVersion.create({
        data: {
          documentId,
          numero,
          nomFichier: entree.nomFichier.slice(0, 200),
          typeMime: format.typeMime,
          tailleOctets: entree.contenu.length,
          sha256,
          cleStockage: cle,
          deposePar: acteur.id,
        },
      });
    });
    // Jamais le nom du fichier dans le journal : il peut contenir un nom de patient.
    await journaliser(db, {
      utilisateurId: acteur.id,
      action: existant ? 'DOCUMENT_VERSION_DEPOSEE' : 'DOCUMENT_DEPOSE',
      entite: 'Document',
      entiteId: documentId,
      apres: { centreId: centre.id, version: numero, tailleOctets: entree.contenu.length, sha256 },
    });
    return { documentId, versionId: version.id, numero };
  } catch (e) {
    await stockage.delete(cle).catch(() => undefined);
    throw e;
  }
}

async function documentDuCentre(db: PrismaClient, documentId: string) {
  const document = await db.document.findFirst({
    where: { id: documentId, supprimeLe: null },
    include: { centre: true },
  });
  if (!document) throw new ErreurDocument('INTROUVABLE', 'Document introuvable.');
  return document;
}

function exigerCentre(
  acteur: Acteur,
  action: 'FICHIER_ENVOYER_SIEGE' | 'PREUVE_VALIDER',
  d: Awaited<ReturnType<typeof documentDuCentre>>,
) {
  const cible = { centre: { id: d.centre.id, regionId: d.centre.regionId, type: d.centre.type } };
  // Centre interdit et document inexistant donnent la même réponse.
  if (!peut(acteur, action, cible))
    throw new ErreurDocument('INTROUVABLE', 'Document introuvable.');
  if (
    !canAccessDocument(
      acteur,
      lectureDroits({
        ...cible,
        visibilite: d.visibilite,
        deposePar: d.deposePar,
        engagementId: d.engagementId,
      }),
    )
  ) {
    throw new ErreurDocument('INTROUVABLE', 'Document introuvable.');
  }
}

async function transition(
  db: PrismaClient,
  acteur: Acteur,
  documentId: string,
  action: 'FICHIER_ENVOYER_SIEGE' | 'PREUVE_VALIDER',
  nom: string,
  appliquer: (d: {
    statut: 'BROUILLON' | 'A_VALIDER' | 'VALIDE' | 'REFUSE';
    visibilite: 'CENTRE' | 'RESEAU_QUALITE' | 'PRIVE_QUALITE';
  }) => {
    statut: 'BROUILLON' | 'A_VALIDER' | 'VALIDE' | 'REFUSE';
    visibilite: 'CENTRE' | 'RESEAU_QUALITE' | 'PRIVE_QUALITE';
  },
  extra: Prisma.DocumentUpdateInput = {},
) {
  const d = await documentDuCentre(db, documentId);
  exigerCentre(acteur, action, d);
  let apres;
  try {
    apres = appliquer({ statut: d.statut, visibilite: d.visibilite });
  } catch (e) {
    if (e instanceof TransitionInterdite)
      throw new ErreurDocument('TRANSITION_INTERDITE', e.message);
    if (e instanceof Error) throw new ErreurDocument('DONNEES_INVALIDES', e.message);
    throw e;
  }
  await db.document.update({ where: { id: documentId }, data: { ...apres, ...extra } });
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: nom,
    entite: 'Document',
    entiteId: documentId,
    avant: { statut: d.statut },
    apres: { statut: apres.statut },
  });
}

export const envoyerAuSiege = (db: PrismaClient, acteur: Acteur, documentId: string) =>
  transition(
    db,
    acteur,
    documentId,
    'FICHIER_ENVOYER_SIEGE',
    'DOCUMENT_ENVOYE_SIEGE',
    apresEnvoiAuSiege,
    { envoyeLe: new Date(), motifRefus: null },
  );

export const validerDocument = (db: PrismaClient, acteur: Acteur, documentId: string) =>
  transition(db, acteur, documentId, 'PREUVE_VALIDER', 'DOCUMENT_VALIDE', apresValidation, {
    motifRefus: null,
  });

export const refuserDocument = (
  db: PrismaClient,
  acteur: Acteur,
  documentId: string,
  motif: string,
) =>
  transition(
    db,
    acteur,
    documentId,
    'PREUVE_VALIDER',
    'DOCUMENT_REFUSE',
    (e) => apresRefus(e, motif),
    { motifRefus: motif.trim() },
  );

/** Documents d'un centre que l'acteur a le droit de voir : le filtre est celui de `canAccessDocument`, rien d'autre. */
export async function listerDocuments(
  db: PrismaClient,
  acteur: Acteur,
  centre: { id: string; regionId: string; type: 'FRANCHISE' | 'SUCCURSALE' },
  ctxDonne: ContexteLecture = {},
) {
  const ctx = await contexteAudit(db, acteur, centre.id, ctxDonne);
  const documents = await db.document.findMany({
    where: { centreId: centre.id, supprimeLe: null },
    include: {
      versions: { orderBy: { numero: 'desc' } },
      engagement: { select: { libelle: true } },
    },
    orderBy: { updatedAt: 'desc' },
  });
  return documents.filter((d) =>
    canAccessDocument(
      acteur,
      lectureDroits({
        centre,
        visibilite: d.visibilite,
        deposePar: d.deposePar,
        engagementId: d.engagementId,
      }),
      ctx,
    ),
  );
}

/**
 * Ids, parmi des documents d'un même centre, de ceux que l'acteur peut ouvrir : même filtre que `listerDocuments`
 * (`canAccessDocument` et contexte d'audit calculé en base). Sert aux écrans qui citent un document (preuves).
 */
export async function documentsLisibles(
  db: PrismaClient,
  acteur: Acteur,
  centre: { id: string; regionId: string; type: 'FRANCHISE' | 'SUCCURSALE' },
  documents: readonly {
    id: string;
    visibilite: 'CENTRE' | 'RESEAU_QUALITE' | 'PRIVE_QUALITE';
    deposePar: string;
    engagementId?: string | null;
  }[],
): Promise<Set<string>> {
  if (documents.length === 0) return new Set();
  const ctx = await contexteAudit(db, acteur, centre.id, {});
  return new Set(
    documents
      .filter((d) =>
        canAccessDocument(
          acteur,
          lectureDroits({
            centre,
            visibilite: d.visibilite,
            deposePar: d.deposePar,
            engagementId: d.engagementId,
          }),
          ctx,
        ),
      )
      .map((d) => d.id),
  );
}

/** Complète le contexte de lecture : le contrôleur d'un audit en cours lit les fichiers « Centre » (calculé en base, jamais fourni par l'appelant). */
async function contexteAudit(
  db: PrismaClient,
  acteur: Acteur,
  centreId: string,
  ctx: ContexteLecture,
): Promise<ContexteLecture> {
  const audit = await auditEnCoursPour(db, acteur, centreId);
  return audit
    ? { ...ctx, auditEnCours: true, auditId: audit.id }
    : { ...ctx, auditEnCours: false };
}

export type ActionOuverture = 'VOIR' | 'TELECHARGER';

/** Ouvre un document : contrôle les droits, journalise l'ouverture, puis relaie le flux. `null` si interdit ou inconnu. */
export async function ouvrirDocument(
  deps: DepsDocuments,
  acteur: Acteur,
  documentId: string,
  action: ActionOuverture,
  numeroVersion?: number,
  ctxDonne: ContexteLecture = {},
) {
  const { db } = deps;
  const d = await db.document.findFirst({
    where: { id: documentId, supprimeLe: null },
    include: { centre: true, versions: { orderBy: { numero: 'desc' } } },
  });
  if (!d) return null;
  const droits = lectureDroits({
    centre: { id: d.centre.id, regionId: d.centre.regionId, type: d.centre.type },
    visibilite: d.visibilite,
    deposePar: d.deposePar,
    engagementId: d.engagementId,
  });
  const ctx = await contexteAudit(db, acteur, d.centre.id, ctxDonne);
  if (!canAccessDocument(acteur, droits, ctx)) return null;

  const courante = d.versions[0];
  const demandee =
    numeroVersion === undefined ? courante : d.versions.find((v) => v.numero === numeroVersion);
  if (!demandee) return null;
  // Les versions précédentes : le siège (rôle global) et la personne qui les a déposées.
  if (demandee.id !== courante?.id && !acteur.roleGlobal && demandee.deposePar !== acteur.id)
    return null;

  const objet = await deps.stockage.get(demandee.cleStockage);
  await db.accesDocument.create({
    data: {
      documentId: d.id,
      versionId: demandee.id,
      utilisateurId: acteur.id,
      action,
      contexte: contexteOuverture(acteur, droits, ctx),
      auditId: ctx.auditId ?? null,
    },
  });
  return {
    stream: objet.stream,
    taille: demandee.tailleOctets,
    typeMime: demandee.typeMime,
    nomFichier: demandee.nomFichier,
  };
}

/** Journal des ouvertures d'un centre (écran 9). Un acteur ne voit que les ouvertures de documents qu'il peut lui-même ouvrir. */
export async function journalOuvertures(
  db: PrismaClient,
  acteur: Acteur,
  centreId: string,
  limite = 50,
) {
  const centre = await trouverCentre(db, acteur, 'JOURNAL_OUVERTURES_LIRE', centreId);
  if (!centre) return [];
  const lignes = await db.accesDocument.findMany({
    where: { document: { centreId: centre.id } },
    orderBy: { le: 'desc' },
    take: limite * 4,
    include: {
      document: { select: { titre: true, visibilite: true, deposePar: true, engagementId: true } },
      version: { select: { numero: true } },
      utilisateur: { select: { prenom: true, nom: true } },
    },
  });
  return lignes
    .filter((l) =>
      canAccessDocument(
        acteur,
        lectureDroits({
          centre,
          visibilite: l.document.visibilite,
          deposePar: l.document.deposePar,
          engagementId: l.document.engagementId,
        }),
      ),
    )
    .slice(0, limite);
}
