import { z } from 'zod';
import type { PrismaClient } from '@/generated/prisma/client';
import { journaliser } from '../journal';
import { type Acteur, peut } from '../droits';
import { CLES_PARAMETRES, seuilsDepuisParametres, validerSeuils } from '../referentiel/bareme';

export class ErreurAdministration extends Error {
  constructor(
    readonly code: 'DROIT_REFUSE' | 'DONNEES_INVALIDES' | 'DOUBLON' | 'INTROUVABLE',
    message: string,
  ) {
    super(message);
  }
}

const texte = (max = 120) => z.string().trim().min(1, 'Champ obligatoire.').max(max);

const SocieteSchema = z.object({ nom: texte(), type: z.enum(['FRANCHISEE', 'INTEGREE']) });
const RegionSchema = z.object({ nom: texte() });
const CentreSchema = z.object({
  nom: texte(),
  ville: texte(),
  departement: z
    .string()
    .trim()
    .regex(/^(\d{2,3}|2[AB])$/, 'Numéro de département invalide.'),
  type: z.enum(['FRANCHISE', 'SUCCURSALE']),
  societeId: z.uuid(),
  // Facultative : par défaut, la région officielle du département.
  regionId: z.uuid().optional(),
});
const SeuilsSchema = z.object({ aPrioriser: z.number(), bienParti: z.number() });

function exiger(acteur: Acteur) {
  if (!peut(acteur, 'ADMINISTRATION_ECRIRE')) {
    throw new ErreurAdministration('DROIT_REFUSE', 'Action réservée à l’administrateur.');
  }
}

function lire<T>(schema: z.ZodType<T>, donnees: unknown): T {
  const r = schema.safeParse(donnees);
  if (!r.success) {
    throw new ErreurAdministration(
      'DONNEES_INVALIDES',
      r.error.issues[0]?.message ?? 'Données invalides.',
    );
  }
  return r.data;
}

function estDoublon(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: string }).code === 'P2002';
}

async function creer<T extends { id: string }>(
  db: PrismaClient,
  acteur: Acteur,
  entite: string,
  donnees: Record<string, unknown>,
  ecrire: () => Promise<T>,
): Promise<T> {
  try {
    const cree = await ecrire();
    await journaliser(db, {
      utilisateurId: acteur.id,
      action: `${entite.toUpperCase()}_CREE`,
      entite,
      entiteId: cree.id,
      apres: donnees as never,
    });
    return cree;
  } catch (e) {
    if (estDoublon(e)) throw new ErreurAdministration('DOUBLON', 'Cet élément existe déjà.');
    throw e;
  }
}

export async function creerSociete(db: PrismaClient, acteur: Acteur, donnees: unknown) {
  exiger(acteur);
  const d = lire(SocieteSchema, donnees);
  return creer(db, acteur, 'Societe', d, () => db.societe.create({ data: d }));
}

export async function creerRegion(db: PrismaClient, acteur: Acteur, donnees: unknown) {
  exiger(acteur);
  const d = lire(RegionSchema, donnees);
  return creer(db, acteur, 'Region', d, () => db.region.create({ data: d }));
}

export async function creerCentre(db: PrismaClient, acteur: Acteur, donnees: unknown) {
  exiger(acteur);
  const d = lire(CentreSchema, donnees);
  const [societe, departement] = await Promise.all([
    db.societe.findUnique({ where: { id: d.societeId } }),
    db.departement.findUnique({ where: { code: d.departement } }),
  ]);
  if (!societe) throw new ErreurAdministration('INTROUVABLE', 'Société inconnue.');
  if (!departement) throw new ErreurAdministration('INTROUVABLE', 'Département inconnu.');
  const regionId = d.regionId ?? departement.regionId;
  if (d.regionId && !(await db.region.findUnique({ where: { id: d.regionId } }))) {
    throw new ErreurAdministration('INTROUVABLE', 'Région inconnue.');
  }
  const donneesCentre = { ...d, regionId };
  return creer(db, acteur, 'Centre', donneesCentre, () =>
    db.centre.create({ data: donneesCentre }),
  );
}

/** Désactive ou réactive un centre. Aucune suppression : l'historique du centre reste intact. */
export async function changerActifCentre(
  db: PrismaClient,
  acteur: Acteur,
  centreId: string,
  actif: boolean,
) {
  exiger(acteur);
  const avant = await db.centre.findUnique({ where: { id: centreId } });
  if (!avant) throw new ErreurAdministration('INTROUVABLE', 'Centre inconnu.');
  if (avant.actif === actif) return avant;
  const apres = await db.centre.update({ where: { id: centreId }, data: { actif } });
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: actif ? 'CENTRE_REACTIVE' : 'CENTRE_DESACTIVE',
    entite: 'Centre',
    entiteId: centreId,
    avant: { actif: avant.actif },
    apres: { actif },
  });
  return apres;
}

export async function modifierSeuils(db: PrismaClient, acteur: Acteur, donnees: unknown) {
  exiger(acteur);
  const nouveaux = lire(SeuilsSchema, donnees);
  try {
    validerSeuils(nouveaux);
  } catch (e) {
    throw new ErreurAdministration('DONNEES_INVALIDES', (e as Error).message);
  }
  const avant = seuilsDepuisParametres(await db.parametre.findMany());
  const valeurs: [string, number, string][] = [
    [
      CLES_PARAMETRES.seuilAPrioriser,
      nouveaux.aPrioriser,
      'Score en dessous duquel un centre est « À prioriser ».',
    ],
    [
      CLES_PARAMETRES.seuilBienParti,
      nouveaux.bienParti,
      'Score à partir duquel un centre est « Bien parti ».',
    ],
  ];
  await db.$transaction(
    valeurs.map(([cle, v, description]) =>
      db.parametre.upsert({
        where: { cle },
        update: { valeur: String(v) },
        create: { cle, valeur: String(v), description },
      }),
    ),
  );
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'SEUILS_MODIFIES',
    entite: 'Parametre',
    avant: { ...avant },
    apres: { ...nouveaux },
  });
  return nouveaux;
}
