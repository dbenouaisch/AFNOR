import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@/generated/prisma/client';
import { getEnv } from './env';

const globalForDb = globalThis as unknown as { prisma?: PrismaClient };

/** Client Prisma unique par processus (réutilisé au rechargement à chaud en développement). */
export function getDb(): PrismaClient {
  globalForDb.prisma ??= new PrismaClient({
    adapter: new PrismaPg({ connectionString: getEnv().DATABASE_URL }),
  });
  return globalForDb.prisma;
}
