-- CreateEnum
CREATE TYPE "SocieteType" AS ENUM ('FRANCHISEE', 'INTEGREE');

-- CreateEnum
CREATE TYPE "RoleGlobal" AS ENUM ('SIEGE_QUALITE', 'CONTROLEUR', 'REFERENT_QUALITE', 'DIRECTEUR_REGIONAL', 'ADMIN');

-- CreateEnum
CREATE TYPE "RoleCentre" AS ENUM ('GERANT', 'RESPONSABLE', 'COLLABORATEUR');

-- AlterTable
ALTER TABLE "Centre" ADD COLUMN     "actif" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "departement" TEXT NOT NULL,
ADD COLUMN     "regionId" UUID NOT NULL,
ADD COLUMN     "societeId" UUID NOT NULL,
ADD COLUMN     "ville" TEXT NOT NULL;

-- CreateTable
CREATE TABLE "Societe" (
    "id" UUID NOT NULL,
    "nom" TEXT NOT NULL,
    "type" "SocieteType" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Societe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Region" (
    "id" UUID NOT NULL,
    "nom" TEXT NOT NULL,

    CONSTRAINT "Region_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Utilisateur" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "prenom" TEXT NOT NULL,
    "motDePasseHash" TEXT NOT NULL,
    "roleGlobal" "RoleGlobal",
    "regionId" UUID,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "derniereConnexion" TIMESTAMP(3),
    "versionJeton" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Utilisateur_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Affectation" (
    "utilisateurId" UUID NOT NULL,
    "centreId" UUID NOT NULL,
    "role" "RoleCentre" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Affectation_pkey" PRIMARY KEY ("utilisateurId","centreId")
);

-- CreateTable
CREATE TABLE "JournalActivite" (
    "id" UUID NOT NULL,
    "utilisateurId" UUID,
    "action" TEXT NOT NULL,
    "entite" TEXT NOT NULL,
    "entiteId" TEXT,
    "avant" JSONB,
    "apres" JSONB,
    "adresseIp" TEXT,
    "le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JournalActivite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Societe_nom_key" ON "Societe"("nom");

-- CreateIndex
CREATE UNIQUE INDEX "Region_nom_key" ON "Region"("nom");

-- CreateIndex
CREATE UNIQUE INDEX "Utilisateur_email_key" ON "Utilisateur"("email");

-- CreateIndex
CREATE INDEX "Affectation_centreId_idx" ON "Affectation"("centreId");

-- CreateIndex
CREATE INDEX "JournalActivite_entite_entiteId_idx" ON "JournalActivite"("entite", "entiteId");

-- CreateIndex
CREATE INDEX "JournalActivite_le_idx" ON "JournalActivite"("le");

-- CreateIndex
CREATE INDEX "Centre_regionId_idx" ON "Centre"("regionId");

-- CreateIndex
CREATE UNIQUE INDEX "Centre_societeId_nom_key" ON "Centre"("societeId", "nom");

-- AddForeignKey
ALTER TABLE "Centre" ADD CONSTRAINT "Centre_societeId_fkey" FOREIGN KEY ("societeId") REFERENCES "Societe"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Centre" ADD CONSTRAINT "Centre_regionId_fkey" FOREIGN KEY ("regionId") REFERENCES "Region"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Utilisateur" ADD CONSTRAINT "Utilisateur_regionId_fkey" FOREIGN KEY ("regionId") REFERENCES "Region"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Affectation" ADD CONSTRAINT "Affectation_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Affectation" ADD CONSTRAINT "Affectation_centreId_fkey" FOREIGN KEY ("centreId") REFERENCES "Centre"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalActivite" ADD CONSTRAINT "JournalActivite_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

