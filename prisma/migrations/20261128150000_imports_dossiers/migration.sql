-- CreateEnum
CREATE TYPE "SourceImport" AS ENUM ('COSIUM', 'WIZZVILLE');

-- CreateEnum
CREATE TYPE "StatutImport" AS ENUM ('ATTENDU', 'RECU', 'EN_CONTROLE', 'CONTROLE', 'A_SURVEILLER', 'REJETE', 'MANQUANT');

-- CreateEnum
CREATE TYPE "OrigineImport" AS ENUM ('AUTO', 'MANUEL');

-- AlterEnum
ALTER TYPE "TypeNotification" ADD VALUE 'IMPORT_MANQUANT';

-- AlterTable
ALTER TABLE "Mesure" ADD COLUMN     "importId" UUID;

-- AlterTable
ALTER TABLE "Regle" ADD COLUMN     "code" TEXT;

-- CreateTable
CREATE TABLE "Import" (
    "id" UUID NOT NULL,
    "source" "SourceImport" NOT NULL,
    "centreId" UUID NOT NULL,
    "periode" DATE NOT NULL,
    "origine" "OrigineImport" NOT NULL DEFAULT 'MANUEL',
    "statut" "StatutImport" NOT NULL,
    "recuLe" TIMESTAMP(3),
    "nbLignes" INTEGER NOT NULL DEFAULT 0,
    "nbSansEquivalent" INTEGER NOT NULL DEFAULT 0,
    "empreinte" TEXT,
    "cleStockage" TEXT,
    "nomOrigine" TEXT,
    "deposePar" UUID,
    "message" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Import_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dossier" (
    "id" UUID NOT NULL,
    "centreId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "refHash" TEXT NOT NULL,
    "vuCosiumLe" DATE,
    "vuWizzvilleLe" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Dossier_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Import_periode_statut_idx" ON "Import"("periode", "statut");

-- CreateIndex
CREATE UNIQUE INDEX "Import_source_centreId_periode_key" ON "Import"("source", "centreId", "periode");

-- CreateIndex
CREATE UNIQUE INDEX "Dossier_code_key" ON "Dossier"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Dossier_centreId_refHash_key" ON "Dossier"("centreId", "refHash");

-- CreateIndex
CREATE UNIQUE INDEX "Regle_code_key" ON "Regle"("code");

-- AddForeignKey
ALTER TABLE "Mesure" ADD CONSTRAINT "Mesure_importId_fkey" FOREIGN KEY ("importId") REFERENCES "Import"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Import" ADD CONSTRAINT "Import_centreId_fkey" FOREIGN KEY ("centreId") REFERENCES "Centre"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dossier" ADD CONSTRAINT "Dossier_centreId_fkey" FOREIGN KEY ("centreId") REFERENCES "Centre"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Codes stables des règles du prototype (ADR 0007)
UPDATE "Regle" SET "code" = 'OTOSCOPIE' WHERE "libelle" = 'Otoscopie bilatérale avant appareillage' AND "code" IS NULL;
UPDATE "Regle" SET "code" = 'AUDIOMETRIE' WHERE "libelle" = 'Audiométrie tonale, vocale et seuils MCL et UCL' AND "code" IS NULL;
UPDATE "Regle" SET "code" = 'OFFRE_100_SANTE' WHERE "libelle" = 'Offre 100 % Santé proposée pour chaque oreille' AND "code" IS NULL;
UPDATE "Regle" SET "code" = 'MESURE_IN_VIVO' WHERE "libelle" = 'Mesure in vivo après réglage' AND "code" IS NULL;
UPDATE "Regle" SET "code" = 'ETALONNAGE' WHERE "libelle" = 'Étalonnage du matériel de moins de 12 mois' AND "code" IS NULL;
UPDATE "Regle" SET "code" = 'NOTICE_GARANTIE' WHERE "libelle" = 'Notice et garantie remises au patient' AND "code" IS NULL;
UPDATE "Regle" SET "code" = 'SUIVI_3_6_12' WHERE "libelle" = 'Séances de contrôle à 3, 6 et 12 mois' AND "code" IS NULL;
UPDATE "Regle" SET "code" = 'COMPTE_RENDU_MEDECIN' WHERE "libelle" = 'Ordonnance conservée et compte rendu au médecin' AND "code" IS NULL;
UPDATE "Regle" SET "code" = 'PROCEDURE_SAV' WHERE "libelle" = 'Procédure SAV et accessoires disponibles' AND "code" IS NULL;
