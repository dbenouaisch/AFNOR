import type { Prisma, PrismaClient } from '@/generated/prisma/client';
import { type Acteur, peut } from '../droits';

// Lecture du journal d'activité, réservée à l'administrateur. L'écriture reste dans `journal.ts` (écriture seule).

export const TAILLE_PAGE_JOURNAL = 50;

export interface FiltreJournal {
  action?: string;
  utilisateur?: string;
  du?: string;
  au?: string;
  page?: number;
}

export class JournalInterdit extends Error {}

export async function lireJournal(db: PrismaClient, acteur: Acteur, f: FiltreJournal) {
  if (!peut(acteur, 'ADMINISTRATION_ECRIRE')) throw new JournalInterdit();
  const jour = (t: string | undefined, fin: boolean) =>
    t && /^\d{4}-\d{2}-\d{2}$/.test(t)
      ? new Date(`${t}T${fin ? '23:59:59.999' : '00:00:00.000'}Z`)
      : undefined;
  const du = jour(f.du, false);
  const au = jour(f.au, true);
  const where: Prisma.JournalActiviteWhereInput = {
    ...(f.action ? { action: { contains: f.action.trim(), mode: 'insensitive' } } : {}),
    ...(f.utilisateur
      ? {
          utilisateur: {
            OR: [
              { email: { contains: f.utilisateur.trim(), mode: 'insensitive' } },
              { nom: { contains: f.utilisateur.trim(), mode: 'insensitive' } },
            ],
          },
        }
      : {}),
    ...(du || au ? { le: { ...(du ? { gte: du } : {}), ...(au ? { lte: au } : {}) } } : {}),
  };
  const page = Math.max(1, Math.floor(f.page ?? 1));
  const [total, lignes] = await Promise.all([
    db.journalActivite.count({ where }),
    db.journalActivite.findMany({
      where,
      orderBy: { le: 'desc' },
      skip: (page - 1) * TAILLE_PAGE_JOURNAL,
      take: TAILLE_PAGE_JOURNAL,
      include: { utilisateur: { select: { email: true, nom: true, prenom: true } } },
    }),
  ]);
  return { total, page, pages: Math.max(1, Math.ceil(total / TAILLE_PAGE_JOURNAL)), lignes };
}
