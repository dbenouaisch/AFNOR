-- CreateEnum
CREATE TYPE "TypeNotification" AS ENUM ('INVITATION_RECUE', 'INVITATION_ACCEPTEE', 'ACCES_MODIFIE');

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "utilisateurId" UUID NOT NULL,
    "type" "TypeNotification" NOT NULL,
    "titre" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "lien" TEXT,
    "luLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Notification_utilisateurId_luLe_idx" ON "Notification"("utilisateurId", "luLe");

-- CreateIndex
CREATE INDEX "Notification_utilisateurId_createdAt_idx" ON "Notification"("utilisateurId", "createdAt");

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

