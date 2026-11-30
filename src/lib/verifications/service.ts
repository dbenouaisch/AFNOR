import { z } from 'zod';
import type { Prisma, PrismaClient, Verification } from '@/generated/prisma/client';
import { clauseCentres } from '../acces/perimetre';
import { type Acteur, type Action, peut, perimetre } from '../droits';
import { journaliser } from '../journal';
import {
  calculerEcheance,
  derniereValide,
  ErreurVerification,
  type StatutControle,
  statutControle,
  verifierDateControle,
} from './regles';

const SEUIL_PAR_DEFAUT_JOURS = 30;
const CLE_SEUIL = 'verification.seuilJours';
const JOUR_MS = 86_400_000;

const debutDuJour = (d: Date) => new Date(Math.floor(d.getTime() / JOUR_MS) * JOUR_MS);

/** Erreur de saisie qui ne correspond à aucun code métier (format, entité introuvable). */
export class SaisieVerificationInvalide extends Error {}

const Uuid = z.string().uuid();

/** Charge le centre et vérifie le droit ; centre inconnu et droit absent donnent la même réponse `INTERDIT`. */
async function centreAutorise(db: PrismaClient, acteur: Acteur, action: Action, centreId: string) {
  if (!Uuid.safeParse(centreId).success) throw new ErreurVerification('INTERDIT');
  const centre = await db.centre.findUnique({ where: { id: centreId } });
  if (
    !centre ||
    !peut(acteur, action, {
      centre: { id: centre.id, regionId: centre.regionId, type: centre.type },
    })
  ) {
    throw new ErreurVerification('INTERDIT');
  }
  return centre;
}

/** Écriture + journal dans une même transaction. */
function transaction<T>(db: PrismaClient, f: (tx: PrismaClient) => Promise<T>): Promise<T> {
  return db.$transaction((tx) => f(tx as unknown as PrismaClient));
}

const Jour = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => new Date(`${s}T00:00:00.000Z`).toISOString().startsWith(s));

const EntreeEnregistrement = z.object({
  centreId: Uuid,
  engagementId: Uuid,
  verifieLe: Jour,
  documentVersionId: Uuid.optional(),
  confirmeSansPreuve: z.boolean().optional(),
  commentaire: z.string().trim().max(2000).optional(),
});

export async function enregistrerVerification(
  db: PrismaClient,
  acteur: Acteur,
  e: {
    centreId: string;
    engagementId: string;
    verifieLe: string;
    documentVersionId?: string;
    confirmeSansPreuve?: boolean;
    commentaire?: string;
  },
  aujourdhui: Date = new Date(),
): Promise<Verification> {
  const centre = await centreAutorise(db, acteur, 'VERIFICATION_ECRIRE', e.centreId);
  const p = EntreeEnregistrement.safeParse(e);
  if (!p.success) throw new SaisieVerificationInvalide('Saisie invalide.');
  const entree = p.data;
  const verifieLe = new Date(`${entree.verifieLe}T00:00:00.000Z`);
  verifierDateControle(verifieLe, aujourdhui);

  const engagement = await db.engagement.findUnique({ where: { id: entree.engagementId } });
  if (!engagement) throw new SaisieVerificationInvalide('Engagement introuvable.');
  const nonApplicable = await db.applicabiliteEngagement.findUnique({
    where: { centreId_engagementId: { centreId: centre.id, engagementId: engagement.id } },
  });
  if (nonApplicable) throw new ErreurVerification('NON_APPLICABLE');

  let echeanceDocument: Date | null = null;
  if (entree.documentVersionId) {
    const version = await db.documentVersion.findUnique({
      where: { id: entree.documentVersionId },
      include: { document: true },
    });
    const doc = version?.document;
    if (
      !doc ||
      doc.centreId !== centre.id ||
      doc.engagementId !== engagement.id ||
      doc.statut === 'REFUSE' ||
      doc.supprimeLe
    ) {
      throw new ErreurVerification('PREUVE_INVALIDE');
    }
    if (doc.echeance && doc.echeance.getTime() < debutDuJour(aujourdhui).getTime()) {
      throw new ErreurVerification('PREUVE_ECHUE');
    }
    echeanceDocument = doc.echeance;
  } else if (!entree.confirmeSansPreuve) {
    throw new ErreurVerification('CONFIRMATION_REQUISE');
  }

  const { echeance, origine } = calculerEcheance(
    verifieLe,
    engagement.dureeValiditeMois,
    echeanceDocument,
  );
  return transaction(db, async (tx) => {
    const v = await tx.verification.create({
      data: {
        centreId: centre.id,
        engagementId: engagement.id,
        verifiePar: acteur.id,
        verifieLe,
        echeance,
        origineEcheance: origine,
        documentVersionId: entree.documentVersionId ?? null,
        sansPreuve: !entree.documentVersionId,
        commentaire: entree.commentaire || null,
      },
    });
    await journaliser(tx, {
      utilisateurId: acteur.id,
      action: 'verification.enregistree',
      entite: 'Verification',
      entiteId: v.id,
      apres: {
        centreId: centre.id,
        engagementId: engagement.id,
        verifieLe: entree.verifieLe,
        echeance: echeance.toISOString().slice(0, 10),
        origineEcheance: origine,
        sansPreuve: v.sansPreuve,
        documentVersionId: v.documentVersionId,
      },
    });
    return v;
  });
}

export async function annulerVerification(
  db: PrismaClient,
  acteur: Acteur,
  verificationId: string,
  motif: string,
): Promise<void> {
  const v = Uuid.safeParse(verificationId).success
    ? await db.verification.findUnique({ where: { id: verificationId } })
    : null;
  if (!v) throw new ErreurVerification('INTERDIT');
  await centreAutorise(db, acteur, 'VERIFICATION_ANNULER', v.centreId);
  const motifNet = (motif ?? '').trim();
  if (!motifNet) throw new ErreurVerification('MOTIF_REQUIS');
  if (v.annuleeLe) return;
  await transaction(db, async (tx) => {
    const maj = await tx.verification.updateMany({
      where: { id: v.id, annuleeLe: null },
      data: { annuleeLe: new Date(), annuleePar: acteur.id, motifAnnulation: motifNet },
    });
    if (maj.count === 0) return;
    await journaliser(tx, {
      utilisateurId: acteur.id,
      action: 'verification.annulee',
      entite: 'Verification',
      entiteId: v.id,
      avant: { centreId: v.centreId, engagementId: v.engagementId },
      apres: { motif: motifNet },
    });
  });
}

export async function definirApplicabilite(
  db: PrismaClient,
  acteur: Acteur,
  e: { centreId: string; engagementId: string; applicable: boolean; motif?: string },
): Promise<void> {
  const centre = await centreAutorise(db, acteur, 'APPLICABILITE_GERER', e.centreId);
  if (!Uuid.safeParse(e.engagementId).success)
    throw new SaisieVerificationInvalide('Saisie invalide.');
  const motif = (e.motif ?? '').trim();
  if (!e.applicable && !motif) throw new ErreurVerification('MOTIF_REQUIS');
  const engagement = await db.engagement.findUnique({ where: { id: e.engagementId } });
  if (!engagement) throw new SaisieVerificationInvalide('Engagement introuvable.');
  const cle = { centreId: centre.id, engagementId: engagement.id };
  await transaction(db, async (tx) => {
    const avant = await tx.applicabiliteEngagement.findUnique({
      where: { centreId_engagementId: cle },
    });
    if (e.applicable) {
      await tx.applicabiliteEngagement.deleteMany({ where: cle });
    } else {
      await tx.applicabiliteEngagement.upsert({
        where: { centreId_engagementId: cle },
        create: { ...cle, motif, decidePar: acteur.id },
        update: { motif, decidePar: acteur.id, decideLe: new Date() },
      });
    }
    await journaliser(tx, {
      utilisateurId: acteur.id,
      action: 'verification.applicabilite',
      entite: 'Centre',
      entiteId: centre.id,
      avant: { engagementId: engagement.id, applicable: !avant, motif: avant?.motif ?? null },
      apres: {
        engagementId: engagement.id,
        applicable: e.applicable,
        motif: e.applicable ? null : motif,
      },
    });
  });
}

export async function reglerDureeValidite(
  db: PrismaClient,
  acteur: Acteur,
  engagementId: string,
  mois: number,
): Promise<void> {
  // Droit réseau : sans centre cible, `peut` se prononce sur le seul rôle global.
  if (!peut(acteur, 'VALIDITE_REGLER')) throw new ErreurVerification('INTERDIT');
  if (!Number.isInteger(mois) || mois < 1 || mois > 60)
    throw new ErreurVerification('DUREE_INVALIDE');
  if (!Uuid.safeParse(engagementId).success)
    throw new SaisieVerificationInvalide('Saisie invalide.');
  const engagement = await db.engagement.findUnique({ where: { id: engagementId } });
  if (!engagement) throw new SaisieVerificationInvalide('Engagement introuvable.');
  await transaction(db, async (tx) => {
    await tx.engagement.update({ where: { id: engagementId }, data: { dureeValiditeMois: mois } });
    await journaliser(tx, {
      utilisateurId: acteur.id,
      action: 'verification.duree',
      entite: 'Engagement',
      entiteId: engagementId,
      avant: { dureeValiditeMois: engagement.dureeValiditeMois },
      apres: { dureeValiditeMois: mois },
    });
  });
}

// --- Lecture --------------------------------------------------------------------------------------------------

export type EtatCouple = {
  centreId: string;
  centreNom: string;
  engagementId: string;
  engagementLibelle: string;
  statut: StatutControle;
  echeance: Date | null;
};

export type LigneRegistre = {
  centre: { id: string; nom: string };
  engagement: { id: string; libelle: string; critere: string; ordre: number };
  statut: StatutControle;
  derniere: {
    id: string;
    verifieLe: Date;
    echeance: Date;
    origineEcheance: Verification['origineEcheance'];
    sansPreuve: boolean;
    verifiePar: string;
    preuve: { documentId: string; version: number; titre: string; retiree: boolean } | null;
  } | null;
};

const inclusionVerification = {
  verificateur: { select: { nom: true, prenom: true } },
  documentVersion: {
    select: {
      numero: true,
      document: { select: { id: true, titre: true, supprimeLe: true } },
    },
  },
} satisfies Prisma.VerificationInclude;

export type VerificationDetaillee = Prisma.VerificationGetPayload<{
  include: typeof inclusionVerification;
}>;

async function seuilJours(db: PrismaClient): Promise<number> {
  const p = await db.parametre.findUnique({ where: { cle: CLE_SEUIL } });
  const n = p ? Number(p.valeur) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : SEUIL_PAR_DEFAUT_JOURS;
}

/** Requête commune : un état par couple centre actif × engagement du référentiel actif (jamais vérifiés compris), sans contrôle de droit. */
async function etatsDetailles(
  db: PrismaClient,
  centreWhere: Prisma.CentreWhereInput,
  engagementId: string | undefined,
  aujourdhui: Date,
) {
  const [centres, engagements, seuil] = await Promise.all([
    db.centre.findMany({
      where: { AND: [centreWhere, { actif: true }] },
      select: { id: true, nom: true },
      orderBy: { nom: 'asc' },
    }),
    db.engagement.findMany({
      where: {
        AND: [
          { critere: { referentiel: { actif: true } } },
          engagementId ? { id: engagementId } : {},
        ],
      },
      include: { critere: { select: { libelle: true, ordre: true } } },
      orderBy: [{ critere: { ordre: 'asc' } }, { ordre: 'asc' }],
    }),
    seuilJours(db),
  ]);
  const centreIds = centres.map((c) => c.id);
  const engagementIds = engagements.map((x) => x.id);
  const [verifications, inapplicables] = await Promise.all([
    db.verification.findMany({
      where: { centreId: { in: centreIds }, engagementId: { in: engagementIds } },
      include: inclusionVerification,
    }),
    db.applicabiliteEngagement.findMany({
      where: { centreId: { in: centreIds }, engagementId: { in: engagementIds } },
      select: { centreId: true, engagementId: true },
    }),
  ]);
  const cle = (c: string, x: string) => `${c}|${x}`;
  const parCouple = new Map<string, VerificationDetaillee[]>();
  for (const v of verifications) {
    const k = cle(v.centreId, v.engagementId);
    const l = parCouple.get(k);
    if (l) l.push(v);
    else parCouple.set(k, [v]);
  }
  const nonApplicables = new Set(inapplicables.map((i) => cle(i.centreId, i.engagementId)));
  return centres.flatMap((centre) =>
    engagements.map((engagement) => {
      const k = cle(centre.id, engagement.id);
      const derniere = derniereValide(parCouple.get(k) ?? []);
      const statut = statutControle(
        { nonApplicable: nonApplicables.has(k), derniere },
        aujourdhui,
        seuil,
      );
      return { centre, engagement, statut, derniere };
    }),
  );
}

/** États de tous les couples centre actif × engagement, sans contrôle de droit (alertes nocturnes). */
export async function etatsCouples(
  db: PrismaClient,
  centreIds: string[] | undefined,
  aujourdhui: Date,
): Promise<EtatCouple[]> {
  const lignes = await etatsDetailles(
    db,
    centreIds ? { id: { in: centreIds } } : {},
    undefined,
    aujourdhui,
  );
  return lignes.map((l) => ({
    centreId: l.centre.id,
    centreNom: l.centre.nom,
    engagementId: l.engagement.id,
    engagementLibelle: l.engagement.libelle,
    statut: l.statut,
    echeance: l.derniere?.echeance ?? null,
  }));
}

const nomComplet = (u: { prenom: string; nom: string }) => `${u.prenom} ${u.nom}`.trim();

export async function lireRegistre(
  db: PrismaClient,
  acteur: Acteur,
  filtre: { centreId?: string; engagementId?: string },
  aujourdhui: Date = new Date(),
): Promise<LigneRegistre[]> {
  if (
    (filtre.centreId !== undefined && !Uuid.safeParse(filtre.centreId).success) ||
    (filtre.engagementId !== undefined && !Uuid.safeParse(filtre.engagementId).success)
  ) {
    throw new ErreurVerification('INTERDIT');
  }
  const where: Prisma.CentreWhereInput[] = [clauseCentres(perimetre(acteur, 'REGISTRE_LIRE'))];
  if (filtre.centreId) where.push({ id: filtre.centreId });
  const lignes = await etatsDetailles(db, { AND: where }, filtre.engagementId, aujourdhui);
  // Le périmètre est conditionnel pour certains rôles : `peut` tranche centre par centre.
  const centres = await db.centre.findMany({
    where: { id: { in: [...new Set(lignes.map((l) => l.centre.id))] } },
    select: { id: true, regionId: true, type: true },
  });
  const autorises = new Set(
    centres.filter((c) => peut(acteur, 'REGISTRE_LIRE', { centre: c })).map((c) => c.id),
  );
  return lignes
    .filter((l) => autorises.has(l.centre.id))
    .map((l) => {
      const d = l.derniere;
      const doc = d?.documentVersion?.document;
      return {
        centre: l.centre,
        engagement: {
          id: l.engagement.id,
          libelle: l.engagement.libelle,
          critere: l.engagement.critere.libelle,
          ordre: l.engagement.ordre,
        },
        statut: l.statut,
        derniere: d
          ? {
              id: d.id,
              verifieLe: d.verifieLe,
              echeance: d.echeance,
              origineEcheance: d.origineEcheance,
              sansPreuve: d.sansPreuve,
              verifiePar: nomComplet(d.verificateur),
              preuve: doc
                ? {
                    documentId: doc.id,
                    version: d.documentVersion!.numero,
                    titre: doc.titre,
                    retiree: doc.supprimeLe !== null,
                  }
                : null,
            }
          : null,
      };
    });
}

/** Toutes les vérifications d'un couple, annulées comprises, la plus récente en tête. */
export async function historique(
  db: PrismaClient,
  acteur: Acteur,
  centreId: string,
  engagementId: string,
): Promise<VerificationDetaillee[]> {
  await centreAutorise(db, acteur, 'REGISTRE_LIRE', centreId);
  if (!Uuid.safeParse(engagementId).success) throw new ErreurVerification('INTERDIT');
  return db.verification.findMany({
    where: { centreId, engagementId },
    include: inclusionVerification,
    orderBy: [{ verifieLe: 'desc' }, { createdAt: 'desc' }],
  });
}
