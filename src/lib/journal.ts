import type { Prisma, PrismaClient } from '@/generated/prisma/client';

export interface EntreeJournal {
  utilisateurId: string | null;
  action: string;
  entite: string;
  entiteId?: string | null;
  avant?: Prisma.InputJsonValue;
  apres?: Prisma.InputJsonValue;
  adresseIp?: string | null;
}

/**
 * Seule porte d'écriture du journal d'activité (écriture seule : aucune fonction de lecture, de
 * modification ni de suppression). Ne jamais y mettre de nom de patient ni de mot de passe.
 */
export async function journaliser(db: PrismaClient, e: EntreeJournal): Promise<void> {
  await db.journalActivite.create({
    data: {
      utilisateurId: e.utilisateurId,
      action: e.action,
      entite: e.entite,
      entiteId: e.entiteId ?? null,
      avant: e.avant,
      apres: e.apres,
      adresseIp: e.adresseIp ?? null,
    },
  });
}
