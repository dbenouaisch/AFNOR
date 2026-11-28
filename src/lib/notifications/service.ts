import type { PrismaClient, TypeNotification } from '@/generated/prisma/client';

export interface NouvelleNotification {
  utilisateurId: string;
  type: TypeNotification;
  titre: string;
  /** Jamais de nom de patient ni de donnée de santé. */
  message: string;
  lien?: string;
}

export async function notifier(db: PrismaClient, n: NouvelleNotification): Promise<void> {
  await db.notification.create({ data: { ...n, lien: n.lien ?? null } });
}

/** Toujours filtré par utilisateur : on ne lit jamais les notifications d'un autre. */
export function listerNotifications(db: PrismaClient, utilisateurId: string, limite = 50) {
  return db.notification.findMany({
    where: { utilisateurId },
    orderBy: { createdAt: 'desc' },
    take: limite,
  });
}

export function compterNonLues(db: PrismaClient, utilisateurId: string): Promise<number> {
  return db.notification.count({ where: { utilisateurId, luLe: null } });
}

export async function marquerLue(db: PrismaClient, utilisateurId: string, id: string) {
  await db.notification.updateMany({
    where: { id, utilisateurId, luLe: null },
    data: { luLe: new Date() },
  });
}

export async function toutMarquerLu(db: PrismaClient, utilisateurId: string) {
  await db.notification.updateMany({
    where: { utilisateurId, luLe: null },
    data: { luLe: new Date() },
  });
}
