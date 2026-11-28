import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Prisma, PrismaClient, SourceImport, StatutImport } from '@/generated/prisma/client';
import { trouverCentre } from '../acces/centres';
import type { Antivirus } from '../documents/antivirus';
import { estTexteUtf8, extensionDe, TAILLE_MAX_PREUVE } from '../documents/format';
import type { Acteur } from '../droits';
import { journaliser } from '../journal';
import { jourUtc } from '../scores/calcul';
import { evaluerJours } from '../scores/evaluation';
import type { StorageService } from '../stockage';
import { type ErreurLigne, agreger, lireExport } from './lecteur';
import { codeDossier, empreinteReference } from './pseudonymisation';
import { STATUTS_EXPLOITABLES, verifierTransition } from './statuts';

export type CodeErreurImport =
  | 'INTROUVABLE'
  | 'DROIT_REFUSE'
  | 'DONNEES_INVALIDES'
  | 'FORMAT_REFUSE'
  | 'TROP_VOLUMINEUX'
  | 'VIRUS';

export class ErreurImport extends Error {
  constructor(
    readonly code: CodeErreurImport,
    message: string,
  ) {
    super(message);
  }
}

export const STATUT_HTTP_IMPORT: Record<CodeErreurImport, number> = {
  INTROUVABLE: 404,
  DROIT_REFUSE: 403,
  DONNEES_INVALIDES: 400,
  FORMAT_REFUSE: 415,
  TROP_VOLUMINEUX: 413,
  VIRUS: 422,
};

export interface DepsImports {
  db: PrismaClient;
  stockage: StorageService;
  antivirus: Antivirus;
  /** `dev`, `test` ou `prod` : segment de la clé de stockage. */
  environnement: string;
  /** Clé HMAC de pseudonymisation (hors base). */
  clePseudonymisation: string;
}

const DepotSchema = z.object({
  source: z.enum(['COSIUM', 'WIZZVILLE']),
  periode: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choisissez la période de l’export.'),
});

export interface DepotImport {
  source: string;
  centreId: string;
  /** AAAA-MM-JJ : dernier jour couvert par l'export. */
  periode: string;
  nomFichier: string;
  contenu: Buffer;
}

export interface ResultatImport {
  id: string;
  statut: StatutImport;
  message: string;
  nbLignes: number;
  nbMesures: number;
  nbSansEquivalent: number;
  erreurs: ErreurLigne[];
  /** Les premières lignes, déjà pseudonymisées (jamais la référence d'origine). */
  apercu: string[];
  /** Le même fichier avait déjà été importé : rien n'a changé. */
  dejaImporte: boolean;
}

const MS_JOUR = 24 * 60 * 60 * 1000;

function lireJourDepot(texte: string): Date {
  const d = new Date(`${texte}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== texte) {
    throw new ErreurImport('DONNEES_INVALIDES', 'Période invalide.');
  }
  return d;
}

/** Passage d'un statut à un autre : vérifié, écrit en base et journalisé. */
async function passer(
  db: PrismaClient,
  acteurId: string | null,
  imp: { id: string; statut: StatutImport },
  vers: StatutImport,
  donnees: Prisma.ImportUpdateInput = {},
): Promise<void> {
  verifierTransition(imp.statut, vers);
  await db.import.update({ where: { id: imp.id }, data: { ...donnees, statut: vers } });
  await journaliser(db, {
    utilisateurId: acteurId,
    action: 'import.statut',
    entite: 'Import',
    entiteId: imp.id,
    avant: { statut: imp.statut },
    apres: { statut: vers },
  });
  imp.statut = vers;
}

/** Codes de règles qu'une source peut renseigner (une règle mixte accepte les deux). */
async function reglesDeLaSource(db: PrismaClient, source: SourceImport) {
  const regles = await db.regle.findMany({
    where: {
      actif: true,
      code: { not: null },
      source: { in: [source, 'COSIUM_WIZZVILLE'] },
    },
    select: { id: true, code: true },
  });
  return new Map(regles.map((r) => [r.code!, r.id]));
}

/**
 * Dépose un export à la main : contrôle du fichier, lecture, pseudonymisation, mesures agrégées, statut.
 * Les rejets de contenu sont enregistrés (statut REJETE) sans conserver le fichier ; les refus de fichier
 * (format, taille, virus, droit) lèvent une erreur et ne laissent aucune trace en base.
 */
export async function deposerImport(
  deps: DepsImports,
  acteur: Acteur,
  entree: DepotImport,
): Promise<ResultatImport> {
  const { db, stockage } = deps;
  const centre = await trouverCentre(db, acteur, 'IMPORTS_DEPOT_MANUEL', entree.centreId, {
    assigneAActeur: false,
  });
  if (!centre) throw new ErreurImport('INTROUVABLE', 'Centre introuvable.');
  if (!centre.actif) throw new ErreurImport('DONNEES_INVALIDES', 'Ce centre est désactivé.');

  const p = DepotSchema.safeParse({ source: entree.source, periode: entree.periode });
  if (!p.success) {
    throw new ErreurImport('DONNEES_INVALIDES', p.error.issues[0]?.message ?? 'Données invalides.');
  }
  const { source } = p.data;
  const periode = lireJourDepot(p.data.periode);
  const aujourdhui = jourUtc(new Date());
  if (periode > aujourdhui) {
    throw new ErreurImport('DONNEES_INVALIDES', 'La période ne peut pas être dans le futur.');
  }
  if (aujourdhui.getTime() - periode.getTime() > 400 * MS_JOUR) {
    throw new ErreurImport('DONNEES_INVALIDES', 'La période est trop ancienne.');
  }

  if (entree.contenu.length > TAILLE_MAX_PREUVE) {
    throw new ErreurImport('TROP_VOLUMINEUX', 'Fichier trop volumineux (25 Mo maximum).');
  }
  if (extensionDe(entree.nomFichier) !== 'csv' || !estTexteUtf8(entree.contenu)) {
    throw new ErreurImport('FORMAT_REFUSE', 'Format refusé : un fichier CSV en UTF-8 est attendu.');
  }
  const av = await deps.antivirus.analyser(entree.contenu);
  if (!av.sain) throw new ErreurImport('VIRUS', av.motif ?? 'Fichier refusé par l’antivirus.');

  const empreinte = createHash('sha256').update(entree.contenu).digest('hex');
  const existant = await db.import.findUnique({
    where: { source_centreId_periode: { source, centreId: centre.id, periode } },
  });
  // Idempotence : le même fichier rejoué ne change rien.
  if (
    existant &&
    existant.empreinte === empreinte &&
    STATUTS_EXPLOITABLES.includes(existant.statut)
  ) {
    return {
      id: existant.id,
      statut: existant.statut,
      message: existant.message,
      nbLignes: existant.nbLignes,
      nbMesures: await db.mesure.count({ where: { importId: existant.id } }),
      nbSansEquivalent: existant.nbSansEquivalent,
      erreurs: [],
      apercu: [],
      dejaImporte: true,
    };
  }

  // Réception : création de la ligne, ou remplacement d'un export précédent de la même période.
  const maintenant = new Date();
  const imp = existant
    ? existant
    : await db.import.create({
        data: { source, centreId: centre.id, periode, statut: 'ATTENDU' },
      });
  await passer(db, acteur.id, imp, 'RECU', {
    recuLe: maintenant,
    origine: 'MANUEL',
    empreinte,
    nomOrigine: entree.nomFichier.slice(0, 200),
    deposePar: acteur.id,
    message: '',
  });
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'import.depose',
    entite: 'Import',
    entiteId: imp.id,
    apres: { source, periode: p.data.periode, taille: entree.contenu.length },
  });
  await passer(db, acteur.id, imp, 'EN_CONTROLE');

  // Un export remplacé ou rejeté ne laisse aucune donnée de l'ancien fichier.
  const purger = async () => {
    await db.mesure.deleteMany({ where: { importId: imp.id } });
    if (existant?.cleStockage && (await stockage.exists(existant.cleStockage))) {
      await stockage.delete(existant.cleStockage);
    }
  };

  const regles = await reglesDeLaSource(db, source);
  const lecture = lireExport(entree.contenu, {
    periode,
    codesAutorises: new Set(regles.keys()),
  });
  if (!lecture.ok) {
    await purger();
    await passer(db, acteur.id, imp, 'REJETE', {
      message: lecture.message,
      nbLignes: 0,
      nbSansEquivalent: 0,
      cleStockage: null,
    });
    return {
      id: imp.id,
      statut: 'REJETE',
      message: lecture.message,
      nbLignes: 0,
      nbMesures: 0,
      nbSansEquivalent: 0,
      erreurs: lecture.erreurs,
      apercu: [],
      dejaImporte: false,
    };
  }

  // Une panne technique ne doit pas laisser l'import bloqué « en contrôle » : il est marqué rejeté, puis l'erreur remonte.
  let cle = '';
  let mesures: ReturnType<typeof agreger> = [];
  let copie: string[] = [];
  try {
    // Pseudonymisation AVANT tout stockage : la référence d'origine ne va ni en base ni dans le fichier gardé.
    const refs = new Map<string, string>();
    for (const l of lecture.lignes) {
      if (!refs.has(l.ref)) {
        refs.set(l.ref, empreinteReference(deps.clePseudonymisation, centre.id, l.ref));
      }
    }
    const codeParEmpreinte = new Map<string, string>();
    for (const h of refs.values())
      codeParEmpreinte.set(h, codeDossier(deps.clePseudonymisation, h));
    copie = [
      'code_dossier;date;regle;resultat',
      ...lecture.lignes.map(
        (l) =>
          `${codeParEmpreinte.get(refs.get(l.ref)!)};${l.jour.toISOString().slice(0, 10)};${l.code};${l.conforme ? 1 : 0}`,
      ),
    ];
    const contenuCopie = Buffer.from(copie.join('\n') + '\n', 'utf-8');
    const AAAA = p.data.periode.slice(0, 4);
    const MM = p.data.periode.slice(5, 7);
    cle = `/cockpit-nf518/${deps.environnement}/imports/${source.toLowerCase()}/${AAAA}/${MM}/${imp.id}`;
    await stockage.put(cle, contenuCopie, {
      size: contenuCopie.length,
      contentType: 'text/csv',
      sha256: createHash('sha256').update(contenuCopie).digest('hex'),
    });

    mesures = agreger(lecture.lignes);
    const regleIds = [...new Set(mesures.map((m) => regles.get(m.code)!))];
    const jours = [...new Set(mesures.map((m) => m.jour.getTime()))].map((t) => new Date(t));
    const hashes = [...codeParEmpreinte.keys()];
    const colonneVu = source === 'COSIUM' ? 'vuCosiumLe' : 'vuWizzvilleLe';

    await db.$transaction(
      async (tx) => {
        await tx.mesure.deleteMany({ where: { importId: imp.id } });
        // Les vraies mesures remplacent les mesures simulées (développement) et celles d'un autre export mixte.
        await tx.mesure.deleteMany({
          where: { centreId: centre.id, regleId: { in: regleIds }, jour: { in: jours } },
        });
        await tx.mesure.createMany({
          data: mesures.map((m) => ({
            regleId: regles.get(m.code)!,
            centreId: centre.id,
            jour: m.jour,
            numerateur: m.numerateur,
            denominateur: m.denominateur,
            importId: imp.id,
          })),
        });
        // Remplacement : les dossiers de l'ancien fichier ne comptent plus pour cette période.
        await tx.dossier.updateMany({
          where: { centreId: centre.id, [colonneVu]: periode },
          data: { [colonneVu]: null },
        });
        for (let i = 0; i < hashes.length; i += 5000) {
          const lot = hashes.slice(i, i + 5000);
          await tx.dossier.createMany({
            data: lot.map((h) => ({
              centreId: centre.id,
              refHash: h,
              code: codeParEmpreinte.get(h)!,
            })),
            skipDuplicates: true,
          });
          await tx.dossier.updateMany({
            where: { centreId: centre.id, refHash: { in: lot } },
            data: { [colonneVu]: periode },
          });
        }
      },
      { timeout: 60_000 },
    );
  } catch (e) {
    await passer(db, acteur.id, imp, 'REJETE', {
      message: 'Erreur technique pendant l’enregistrement : redéposez le fichier.',
      cleStockage: null,
    });
    throw e;
  }

  const nl = lecture.lignes.length;
  const message = `${nl.toLocaleString('fr-FR')} ligne${nl > 1 ? 's' : ''} lue${nl > 1 ? 's' : ''}, ${mesures.length} mesure${mesures.length > 1 ? 's' : ''} enregistrée${mesures.length > 1 ? 's' : ''}.`;
  await passer(db, acteur.id, imp, 'CONTROLE', {
    message,
    nbLignes: lecture.lignes.length,
    cleStockage: cle,
    nbSansEquivalent: 0,
  });
  // Un export tardif résout le « manquant » en cours pour ce centre et ce logiciel.
  const resolus = await db.import.deleteMany({
    where: { source, centreId: centre.id, statut: 'MANQUANT', id: { not: imp.id } },
  });
  if (resolus.count > 0) {
    await journaliser(db, {
      utilisateurId: acteur.id,
      action: 'import.manquant_resolu',
      entite: 'Import',
      entiteId: imp.id,
    });
  }
  const sansEquivalent = await rapprocher(db, acteur.id, centre.id, periode);

  // Les scores du centre se mettent à jour tout de suite ; la nuit les recalcule de toute façon.
  await evaluerJours(db, [maintenant], { centreIds: [centre.id] });

  const final = await db.import.findUniqueOrThrow({ where: { id: imp.id } });
  return {
    id: imp.id,
    statut: final.statut,
    message: final.message,
    nbLignes: lecture.lignes.length,
    nbMesures: mesures.length,
    nbSansEquivalent: sansEquivalent,
    erreurs: [],
    apercu: copie.slice(0, 6),
    dejaImporte: false,
  };
}

/**
 * Rapprochement Cosium / Wizzville pour un centre et une période : tant qu'un seul logiciel a livré, rien
 * à comparer. Dès que les deux ont livré, les dossiers présents d'un seul côté mettent les deux imports
 * « à surveiller » ; l'écart revenu à zéro (nouveau dépôt) les remet à « terminé ».
 * Renvoie le nombre de dossiers sans équivalent (0 si un seul logiciel a livré).
 */
export async function rapprocher(
  db: PrismaClient,
  acteurId: string | null,
  centreId: string,
  periode: Date,
): Promise<number> {
  const imports = await db.import.findMany({
    where: { centreId, periode, statut: { in: [...STATUTS_EXPLOITABLES] } },
  });
  if (imports.length < 2) {
    // Un seul logiciel a livré : rien à comparer, un éventuel écart passé n'a plus de sens.
    for (const i of imports) {
      if (i.statut === 'A_SURVEILLER')
        await passer(db, acteurId, i, 'CONTROLE', { nbSansEquivalent: 0 });
    }
    return 0;
  }
  const [cosium, wizzville] = [
    db.dossier.count({
      where: {
        centreId,
        vuCosiumLe: periode,
        OR: [{ vuWizzvilleLe: null }, { vuWizzvilleLe: { not: periode } }],
      },
    }),
    db.dossier.count({
      where: {
        centreId,
        vuWizzvilleLe: periode,
        OR: [{ vuCosiumLe: null }, { vuCosiumLe: { not: periode } }],
      },
    }),
  ];
  const ecart = (await cosium) + (await wizzville);
  const cible: StatutImport = ecart > 0 ? 'A_SURVEILLER' : 'CONTROLE';
  for (const i of imports) {
    const base = i.message
      .replace(/\s*\d+ dossiers? sans équivalent dans l’autre logiciel\./, '')
      .trim();
    const message =
      ecart > 0
        ? `${base} ${ecart} dossier${ecart > 1 ? 's' : ''} sans équivalent dans l’autre logiciel.`.trim()
        : base;
    if (i.statut !== cible)
      await passer(db, acteurId, i, cible, { nbSansEquivalent: ecart, message });
    else
      await db.import.update({ where: { id: i.id }, data: { nbSansEquivalent: ecart, message } });
  }
  return ecart;
}
