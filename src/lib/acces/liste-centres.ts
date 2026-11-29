import type { CentreType, Prisma, PrismaClient } from '@/generated/prisma/client';
import { type Acteur, type Action, perimetre } from '../droits';
import { clauseCentres } from './perimetre';

export interface FiltresCentres {
  recherche?: string;
  type?: CentreType;
  regionId?: string;
  societeId?: string;
  /** Filtres par colonne : contiennent le texte (département : commence par). */
  nom?: string;
  ville?: string;
  departement?: string;
  /** Prénom, nom ou e-mail d'un gérant du centre ; plusieurs mots se cumulent. */
  gerant?: string;
  /** Écrans d'administration : montre aussi les centres désactivés. */
  inclureInactifs?: boolean;
}

export const COLONNES_TRI = ['nom', 'departement', 'ville', 'gerant'] as const;
export type ColonneTri = (typeof COLONNES_TRI)[number];
export interface TriCentres {
  colonne: ColonneTri;
  sens: 'asc' | 'desc';
}

/** Lit `?tri=ville&sens=desc` sans jamais faire confiance à la valeur reçue. */
export function lireTri(tri?: string, sens?: string): TriCentres {
  const colonne = COLONNES_TRI.find((c) => c === tri) ?? 'nom';
  return { colonne, sens: sens === 'desc' ? 'desc' : 'asc' };
}

/** Le périmètre de l'acteur et les filtres de l'utilisateur se cumulent : un filtre ne peut qu'étrécir. */
export function clauseListe(
  acteur: Acteur,
  action: Action,
  filtres: FiltresCentres,
): Prisma.CentreWhereInput {
  const recherche = filtres.recherche?.trim();
  const et: Prisma.CentreWhereInput[] = [clauseCentres(perimetre(acteur, action))];
  if (!filtres.inclureInactifs) et.push({ actif: true });
  if (recherche) {
    et.push({
      OR: [
        { nom: { contains: recherche, mode: 'insensitive' } },
        { ville: { contains: recherche, mode: 'insensitive' } },
        { departement: { startsWith: recherche } },
      ],
    });
  }
  const contient = (v?: string) => v?.trim() || undefined;
  if (contient(filtres.nom))
    et.push({ nom: { contains: contient(filtres.nom), mode: 'insensitive' } });
  if (contient(filtres.ville))
    et.push({ ville: { contains: contient(filtres.ville), mode: 'insensitive' } });
  if (contient(filtres.departement))
    et.push({ departement: { startsWith: contient(filtres.departement) } });
  for (const mot of (contient(filtres.gerant) ?? '').split(/\s+/).filter(Boolean)) {
    et.push({
      affectations: {
        some: {
          role: 'GERANT',
          utilisateur: {
            OR: [
              { prenom: { contains: mot, mode: 'insensitive' } },
              { nom: { contains: mot, mode: 'insensitive' } },
              { email: { contains: mot, mode: 'insensitive' } },
            ],
          },
        },
      },
    });
  }
  if (filtres.type) et.push({ type: filtres.type });
  if (filtres.regionId) et.push({ regionId: filtres.regionId });
  if (filtres.societeId) et.push({ societeId: filtres.societeId });
  return { AND: et };
}

type CentreListe = Awaited<ReturnType<typeof chargerCentres>>[number];

function chargerCentres(db: PrismaClient, where: Prisma.CentreWhereInput) {
  return db.centre.findMany({
    where,
    include: {
      societe: { select: { nom: true } },
      region: { select: { nom: true } },
      affectations: {
        where: { role: 'GERANT' },
        select: { utilisateur: { select: { prenom: true, nom: true } } },
      },
    },
  });
}

/** « Prénom Nom » des gérants du centre, séparés par une virgule ; chaîne vide si aucun. */
export function gerantsDuCentre(c: CentreListe): string {
  return c.affectations
    .map((a) => `${a.utilisateur.prenom} ${a.utilisateur.nom}`)
    .sort((a, b) => a.localeCompare(b, 'fr'))
    .join(', ');
}

const cleTri: Record<ColonneTri, (c: CentreListe) => string> = {
  nom: (c) => c.nom,
  departement: (c) => c.departement,
  ville: (c) => c.ville,
  gerant: gerantsDuCentre,
};

/** Tri en mémoire (quelques centaines de lignes) : le gérant est une relation, que la base ne sait pas trier. */
export function trierCentres<T extends CentreListe>(centres: T[], tri: TriCentres): T[] {
  const cle = cleTri[tri.colonne];
  const signe = tri.sens === 'desc' ? -1 : 1;
  return [...centres].sort((a, b) => {
    const va = cle(a);
    const vb = cle(b);
    // Les centres sans valeur (pas de gérant) restent en fin de liste dans les deux sens.
    if (!va !== !vb) return va ? -1 : 1;
    return (
      signe * va.localeCompare(vb, 'fr', { numeric: true, sensitivity: 'base' }) ||
      a.nom.localeCompare(b.nom, 'fr')
    );
  });
}

export async function listerCentresFiltres(
  db: PrismaClient,
  acteur: Acteur,
  action: Action,
  filtres: FiltresCentres = {},
  tri: TriCentres = { colonne: 'nom', sens: 'asc' },
) {
  return trierCentres(await chargerCentres(db, clauseListe(acteur, action, filtres)), tri);
}
