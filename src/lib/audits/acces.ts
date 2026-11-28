import type { PrismaClient } from '@/generated/prisma/client';
import type { Acteur } from '../droits';

/**
 * Vrai si l'acteur est le contrôleur d'un audit EN_COURS sur ce centre : seul cas où il lit les fichiers « Centre ».
 * Renvoie aussi l'audit, pour journaliser le contexte de l'ouverture.
 */
export async function auditEnCoursPour(
  db: PrismaClient,
  acteur: Acteur,
  centreId: string,
): Promise<{ id: string } | null> {
  if (acteur.roleGlobal !== 'CONTROLEUR' || !acteur.actif) return null;
  return db.audit.findFirst({
    where: { centreId, controleurId: acteur.id, statut: 'EN_COURS' },
    select: { id: true },
  });
}
