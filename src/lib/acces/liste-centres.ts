import type { CentreType, Prisma, PrismaClient } from '@/generated/prisma/client';
import { type Acteur, type Action, perimetre } from '../droits';
import { clauseCentres } from './perimetre';

export interface FiltresCentres {
  recherche?: string;
  type?: CentreType;
  regionId?: string;
  societeId?: string;
}

/** Le périmètre de l'acteur et les filtres de l'utilisateur se cumulent : un filtre ne peut qu'étrécir. */
export function clauseListe(
  acteur: Acteur,
  action: Action,
  filtres: FiltresCentres,
): Prisma.CentreWhereInput {
  const recherche = filtres.recherche?.trim();
  const et: Prisma.CentreWhereInput[] = [clauseCentres(perimetre(acteur, action)), { actif: true }];
  if (recherche) {
    et.push({
      OR: [
        { nom: { contains: recherche, mode: 'insensitive' } },
        { ville: { contains: recherche, mode: 'insensitive' } },
        { departement: { startsWith: recherche } },
      ],
    });
  }
  if (filtres.type) et.push({ type: filtres.type });
  if (filtres.regionId) et.push({ regionId: filtres.regionId });
  if (filtres.societeId) et.push({ societeId: filtres.societeId });
  return { AND: et };
}

export function listerCentresFiltres(
  db: PrismaClient,
  acteur: Acteur,
  action: Action,
  filtres: FiltresCentres = {},
) {
  return db.centre.findMany({
    where: clauseListe(acteur, action, filtres),
    include: { societe: { select: { nom: true } }, region: { select: { nom: true } } },
    orderBy: { nom: 'asc' },
  });
}
