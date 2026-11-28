import type { Centre, PrismaClient } from '@/generated/prisma/client';
import { type Acteur, type Action, type Cible, peut, perimetre } from '../droits';
import { clauseCentres } from './perimetre';

/** Centres sur lesquels l'acteur a ce droit, triés par nom. Liste vide si aucun droit. */
export function listerCentres(db: PrismaClient, acteur: Acteur, action: Action): Promise<Centre[]> {
  return db.centre.findMany({
    where: { ...clauseCentres(perimetre(acteur, action)), actif: true },
    orderBy: { nom: 'asc' },
  });
}

/**
 * Un centre, si l'acteur a ce droit dessus, sinon `null`. Centre inexistant et centre interdit donnent
 * la même réponse, pour ne pas révéler l'existence d'un centre à qui n'y a pas droit.
 * `cible` apporte les conditions de l'objet (tâche assignée, audit en cours, etc.).
 */
export async function trouverCentre(
  db: PrismaClient,
  acteur: Acteur,
  action: Action,
  centreId: string,
  cible: Omit<Cible, 'centre'> = {},
): Promise<Centre | null> {
  const centre = await db.centre.findFirst({
    // AND explicite : la clause de périmètre peut elle-même porter sur `id` et ne doit pas écraser `centreId`.
    where: { AND: [{ id: centreId }, clauseCentres(perimetre(acteur, action))] },
  });
  if (!centre) return null;
  const autorise = peut(acteur, action, {
    ...cible,
    centre: { id: centre.id, regionId: centre.regionId, type: centre.type },
  });
  return autorise ? centre : null;
}
