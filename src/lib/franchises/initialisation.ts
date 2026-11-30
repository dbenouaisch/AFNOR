import type { PrismaClient } from '@/generated/prisma/client';

/**
 * Reprise des données existantes, idempotente : chaque centre franchisé actif sans propriétaire dont exactement un
 * compte est GERANT devient la possession de ce compte (fiche créée si besoin, téléphone à compléter). Les autres
 * restent « sans propriétaire », à traiter par le siège.
 */
export async function initialiserPossessions(
  db: PrismaClient,
  le: Date,
): Promise<{ crees: number; sansProprietaire: number }> {
  const debut = new Date(Date.UTC(le.getUTCFullYear(), le.getUTCMonth(), le.getUTCDate()));
  const centres = await db.centre.findMany({
    where: { type: 'FRANCHISE', actif: true, possessions: { none: { fin: null } } },
    include: { affectations: { where: { role: 'GERANT' } } },
  });
  let crees = 0;
  let sansProprietaire = 0;
  for (const centre of centres) {
    if (centre.affectations.length !== 1) {
      sansProprietaire++;
      continue;
    }
    const utilisateurId = centre.affectations[0]!.utilisateurId;
    await db.$transaction(async (tx) => {
      const fiche =
        (await tx.franchise.findUnique({ where: { utilisateurId } })) ??
        (await tx.franchise.create({ data: { utilisateurId } }));
      await tx.possession.create({ data: { franchiseId: fiche.id, centreId: centre.id, debut } });
    });
    crees++;
  }
  return { crees, sansProprietaire };
}
