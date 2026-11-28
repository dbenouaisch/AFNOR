-- CreateEnum
CREATE TYPE "StatutTache" AS ENUM ('EN_ATTENTE', 'EN_COURS', 'TERMINEE', 'ECHEC');
-- CreateTable
CREATE TABLE "TacheNocturne" (
    "id" UUID NOT NULL,
    "nom" TEXT NOT NULL,
    "jour" DATE NOT NULL,
    "ordre" INTEGER NOT NULL,
    "statut" "StatutTache" NOT NULL DEFAULT 'EN_ATTENTE',
    "tentatives" INTEGER NOT NULL DEFAULT 0,
    "apresLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "debutLe" TIMESTAMP(3),
    "finLe" TIMESTAMP(3),
    "erreur" TEXT,
    "resultat" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TacheNocturne_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE INDEX "TacheNocturne_statut_apresLe_idx" ON "TacheNocturne"("statut", "apresLe");
-- CreateIndex
CREATE UNIQUE INDEX "TacheNocturne_nom_jour_key" ON "TacheNocturne"("nom", "jour");
