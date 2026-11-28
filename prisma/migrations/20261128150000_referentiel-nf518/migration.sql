-- CreateEnum
CREATE TYPE "SourceRegle" AS ENUM ('COSIUM', 'WIZZVILLE', 'COSIUM_WIZZVILLE', 'DECLARATIF');

-- CreateEnum
CREATE TYPE "UniteRegle" AS ENUM ('POURCENT', 'HEURES', 'NOMBRE');

-- CreateTable
CREATE TABLE "Referentiel" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "revision" TEXT NOT NULL,
    "miseAJourLe" DATE NOT NULL,
    "applicableDepuis" DATE NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Referentiel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Critere" (
    "id" UUID NOT NULL,
    "referentielId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,

    CONSTRAINT "Critere_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Engagement" (
    "id" UUID NOT NULL,
    "critereId" UUID NOT NULL,
    "libelle" TEXT NOT NULL,
    "libelleCentre" TEXT,
    "detail" TEXT,
    "pagePdf" INTEGER,
    "ordre" INTEGER NOT NULL,

    CONSTRAINT "Engagement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Regle" (
    "id" UUID NOT NULL,
    "engagementId" UUID NOT NULL,
    "libelle" TEXT NOT NULL,
    "source" "SourceRegle" NOT NULL,
    "donneeUtilisee" TEXT NOT NULL,
    "seuil" DECIMAL(6,2),
    "unite" "UniteRegle" NOT NULL,
    "fenetreJours" INTEGER NOT NULL DEFAULT 90,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "Regle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Parametre" (
    "cle" TEXT NOT NULL,
    "valeur" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Parametre_pkey" PRIMARY KEY ("cle")
);

-- CreateIndex
CREATE UNIQUE INDEX "Referentiel_code_revision_key" ON "Referentiel"("code", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "Critere_referentielId_code_key" ON "Critere"("referentielId", "code");

-- CreateIndex
CREATE INDEX "Engagement_critereId_idx" ON "Engagement"("critereId");

-- CreateIndex
CREATE UNIQUE INDEX "Engagement_critereId_libelle_key" ON "Engagement"("critereId", "libelle");

-- CreateIndex
CREATE INDEX "Regle_engagementId_idx" ON "Regle"("engagementId");

-- AddForeignKey
ALTER TABLE "Critere" ADD CONSTRAINT "Critere_referentielId_fkey" FOREIGN KEY ("referentielId") REFERENCES "Referentiel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Engagement" ADD CONSTRAINT "Engagement_critereId_fkey" FOREIGN KEY ("critereId") REFERENCES "Critere"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Regle" ADD CONSTRAINT "Regle_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "Engagement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

