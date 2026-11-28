-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TypeNotification" ADD VALUE 'ACTION_CREEE';
ALTER TYPE "TypeNotification" ADD VALUE 'ACTION_ASSIGNEE';
ALTER TYPE "TypeNotification" ADD VALUE 'ACTION_ECHEANCE';
ALTER TYPE "TypeNotification" ADD VALUE 'ACTION_RETARD';
ALTER TYPE "TypeNotification" ADD VALUE 'ACTION_ROUVERTE';
ALTER TYPE "TypeNotification" ADD VALUE 'ALERTE_SCORE';
ALTER TYPE "TypeNotification" ADD VALUE 'ALERTE_ESCALADE';

