-- CreateEnum
CREATE TYPE "TypeAction" AS ENUM ('CONTROLE_EFFICACITE', 'COMPTE_RENDU_MEDECIN', 'RECLAMATION', 'DEPOT_PREUVE', 'AUTRE');

-- CreateEnum
CREATE TYPE "OrigineAction" AS ENUM ('AUDIT', 'ALERTE', 'IMPORT', 'MANUELLE');

-- CreateEnum
CREATE TYPE "StatutAction" AS ENUM ('OUVERTE', 'EN_COURS', 'CLOTUREE', 'ANNULEE');

-- CreateEnum
CREATE TYPE "TypeSeance" AS ENUM ('M3', 'M6', 'M12');

-- CreateEnum
CREATE TYPE "StatutSeance" AS ENUM ('A_PROGRAMMER', 'PROGRAMMEE', 'REALISEE', 'NON_REALISEE');

-- CreateEnum
CREATE TYPE "EvolutionAudition" AS ENUM ('STABLE', 'LEGERE_EVOLUTION', 'ORIENTER_MEDECIN');

-- CreateEnum
CREATE TYPE "Satisfaction" AS ENUM ('TRES_SATISFAIT', 'SATISFAIT', 'MITIGE', 'PEU_SATISFAIT', 'PAS_SATISFAIT');

-- CreateEnum
CREATE TYPE "SourceSeance" AS ENUM ('WIZZVILLE', 'DECLARATIVE');

-- CreateEnum
CREATE TYPE "FamilleAlerte" AS ENUM ('SCORE', 'TECHNIQUE');

-- CreateEnum
CREATE TYPE "NiveauAlerte" AS ENUM ('INFORMATION', 'ALERTE', 'ESCALADE', 'RELANCE_TECHNIQUE');

-- CreateEnum
CREATE TYPE "StatutAlerte" AS ENUM ('OUVERTE', 'RESOLUE');

-- CreateTable
CREATE TABLE "Action" (
    "id" UUID NOT NULL,
    "centreId" UUID NOT NULL,
    "engagementId" UUID,
    "titre" TEXT NOT NULL,
    "pourquoi" TEXT NOT NULL DEFAULT '',
    "type" "TypeAction" NOT NULL DEFAULT 'AUTRE',
    "origine" "OrigineAction" NOT NULL DEFAULT 'MANUELLE',
    "alerteId" UUID,
    "auditId" UUID,
    "constatId" UUID,
    "responsableId" UUID,
    "echeance" DATE NOT NULL,
    "dureeEstimeeMin" INTEGER,
    "statut" "StatutAction" NOT NULL DEFAULT 'OUVERTE',
    "motifReouverture" TEXT,
    "clotureeLe" TIMESTAMP(3),
    "creePar" UUID,
    "dernierRappel" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Action_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActionDossier" (
    "actionId" UUID NOT NULL,
    "dossierId" UUID NOT NULL,

    CONSTRAINT "ActionDossier_pkey" PRIMARY KEY ("actionId","dossierId")
);

-- CreateTable
CREATE TABLE "SeanceControle" (
    "id" UUID NOT NULL,
    "dossierId" UUID NOT NULL,
    "actionId" UUID,
    "type" "TypeSeance" NOT NULL,
    "statut" "StatutSeance" NOT NULL DEFAULT 'A_PROGRAMMER',
    "datePrevue" DATE,
    "dateRealisee" DATE,
    "evolution" "EvolutionAudition",
    "satisfaction" "Satisfaction",
    "note" TEXT,
    "confirmeSansNomPatient" BOOLEAN NOT NULL DEFAULT false,
    "source" "SourceSeance" NOT NULL DEFAULT 'DECLARATIVE',
    "saisiPar" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SeanceControle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Alerte" (
    "id" UUID NOT NULL,
    "centreId" UUID NOT NULL,
    "engagementId" UUID,
    "famille" "FamilleAlerte" NOT NULL,
    "niveau" "NiveauAlerte" NOT NULL,
    "statut" "StatutAlerte" NOT NULL DEFAULT 'OUVERTE',
    "ouverteLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolueLe" TIMESTAMP(3),
    "prochaineAction" TEXT,

    CONSTRAINT "Alerte_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Action_constatId_key" ON "Action"("constatId");

-- CreateIndex
CREATE INDEX "Action_centreId_statut_idx" ON "Action"("centreId", "statut");

-- CreateIndex
CREATE INDEX "Action_responsableId_statut_idx" ON "Action"("responsableId", "statut");

-- CreateIndex
CREATE INDEX "Action_echeance_idx" ON "Action"("echeance");

-- CreateIndex
CREATE UNIQUE INDEX "SeanceControle_dossierId_type_key" ON "SeanceControle"("dossierId", "type");

-- CreateIndex
CREATE INDEX "Alerte_centreId_statut_idx" ON "Alerte"("centreId", "statut");

-- AddForeignKey
ALTER TABLE "Action" ADD CONSTRAINT "Action_centreId_fkey" FOREIGN KEY ("centreId") REFERENCES "Centre"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Action" ADD CONSTRAINT "Action_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "Engagement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Action" ADD CONSTRAINT "Action_alerteId_fkey" FOREIGN KEY ("alerteId") REFERENCES "Alerte"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Action" ADD CONSTRAINT "Action_responsableId_fkey" FOREIGN KEY ("responsableId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActionDossier" ADD CONSTRAINT "ActionDossier_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "Action"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActionDossier" ADD CONSTRAINT "ActionDossier_dossierId_fkey" FOREIGN KEY ("dossierId") REFERENCES "Dossier"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeanceControle" ADD CONSTRAINT "SeanceControle_dossierId_fkey" FOREIGN KEY ("dossierId") REFERENCES "Dossier"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeanceControle" ADD CONSTRAINT "SeanceControle_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "Action"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alerte" ADD CONSTRAINT "Alerte_centreId_fkey" FOREIGN KEY ("centreId") REFERENCES "Centre"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alerte" ADD CONSTRAINT "Alerte_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "Engagement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

