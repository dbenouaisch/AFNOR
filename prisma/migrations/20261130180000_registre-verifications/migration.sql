-- CreateEnum
CREATE TYPE "OrigineEcheance" AS ENUM ('DUREE_ENGAGEMENT', 'DOCUMENT');

-- AlterEnum
ALTER TYPE "FamilleAlerte" ADD VALUE 'VERIFICATION';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TypeNotification" ADD VALUE 'VERIFICATION_ECHEANCE';
ALTER TYPE "TypeNotification" ADD VALUE 'VERIFICATION_ECHUE';

-- AlterTable
ALTER TABLE "Engagement" ADD COLUMN     "dureeValiditeMois" INTEGER NOT NULL DEFAULT 12;

-- CreateTable
CREATE TABLE "Verification" (
    "id" UUID NOT NULL,
    "centreId" UUID NOT NULL,
    "engagementId" UUID NOT NULL,
    "verifiePar" UUID NOT NULL,
    "verifieLe" DATE NOT NULL,
    "echeance" DATE NOT NULL,
    "origineEcheance" "OrigineEcheance" NOT NULL,
    "documentVersionId" UUID,
    "sansPreuve" BOOLEAN NOT NULL,
    "commentaire" TEXT,
    "annuleeLe" TIMESTAMP(3),
    "annuleePar" UUID,
    "motifAnnulation" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicabiliteEngagement" (
    "id" UUID NOT NULL,
    "centreId" UUID NOT NULL,
    "engagementId" UUID NOT NULL,
    "motif" TEXT NOT NULL,
    "decidePar" UUID NOT NULL,
    "decideLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApplicabiliteEngagement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Verification_centreId_engagementId_verifieLe_idx" ON "Verification"("centreId", "engagementId", "verifieLe");

-- CreateIndex
CREATE UNIQUE INDEX "ApplicabiliteEngagement_centreId_engagementId_key" ON "ApplicabiliteEngagement"("centreId", "engagementId");

-- AddForeignKey
ALTER TABLE "Verification" ADD CONSTRAINT "Verification_centreId_fkey" FOREIGN KEY ("centreId") REFERENCES "Centre"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Verification" ADD CONSTRAINT "Verification_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "Engagement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Verification" ADD CONSTRAINT "Verification_verifiePar_fkey" FOREIGN KEY ("verifiePar") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Verification" ADD CONSTRAINT "Verification_documentVersionId_fkey" FOREIGN KEY ("documentVersionId") REFERENCES "DocumentVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicabiliteEngagement" ADD CONSTRAINT "ApplicabiliteEngagement_centreId_fkey" FOREIGN KEY ("centreId") REFERENCES "Centre"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicabiliteEngagement" ADD CONSTRAINT "ApplicabiliteEngagement_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "Engagement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicabiliteEngagement" ADD CONSTRAINT "ApplicabiliteEngagement_decidePar_fkey" FOREIGN KEY ("decidePar") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
