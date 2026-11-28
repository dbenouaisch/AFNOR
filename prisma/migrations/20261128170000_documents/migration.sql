-- CreateEnum
CREATE TYPE "DocumentType" AS ENUM ('PREUVE', 'EXPORT', 'RAPPORT', 'AUTRE');

-- CreateEnum
CREATE TYPE "DocumentVisibilite" AS ENUM ('CENTRE', 'RESEAU_QUALITE', 'PRIVE_QUALITE');

-- CreateEnum
CREATE TYPE "DocumentStatut" AS ENUM ('BROUILLON', 'A_VALIDER', 'VALIDE', 'REFUSE');

-- CreateEnum
CREATE TYPE "ActionAcces" AS ENUM ('VOIR', 'TELECHARGER');

-- CreateEnum
CREATE TYPE "ContexteAcces" AS ENUM ('ESPACE_CENTRE', 'ENVOYE_SIEGE', 'PENDANT_AUDIT');

-- CreateTable
CREATE TABLE "Document" (
    "id" UUID NOT NULL,
    "centreId" UUID NOT NULL,
    "titre" TEXT NOT NULL,
    "engagementId" UUID,
    "type" "DocumentType" NOT NULL DEFAULT 'PREUVE',
    "visibilite" "DocumentVisibilite" NOT NULL DEFAULT 'CENTRE',
    "statut" "DocumentStatut" NOT NULL DEFAULT 'BROUILLON',
    "echeance" DATE,
    "motifRefus" TEXT,
    "deposePar" UUID NOT NULL,
    "envoyeLe" TIMESTAMP(3),
    "supprimeLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentVersion" (
    "id" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "numero" INTEGER NOT NULL,
    "nomFichier" TEXT NOT NULL,
    "typeMime" TEXT NOT NULL,
    "tailleOctets" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "cleStockage" TEXT NOT NULL,
    "deposePar" UUID NOT NULL,
    "deposeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccesDocument" (
    "id" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "versionId" UUID NOT NULL,
    "utilisateurId" UUID NOT NULL,
    "action" "ActionAcces" NOT NULL,
    "contexte" "ContexteAcces" NOT NULL,
    "le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccesDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Document_centreId_idx" ON "Document"("centreId");

-- CreateIndex
CREATE INDEX "Document_engagementId_idx" ON "Document"("engagementId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentVersion_cleStockage_key" ON "DocumentVersion"("cleStockage");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentVersion_documentId_numero_key" ON "DocumentVersion"("documentId", "numero");

-- CreateIndex
CREATE INDEX "AccesDocument_documentId_idx" ON "AccesDocument"("documentId");

-- CreateIndex
CREATE INDEX "AccesDocument_le_idx" ON "AccesDocument"("le");

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_centreId_fkey" FOREIGN KEY ("centreId") REFERENCES "Centre"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "Engagement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_deposePar_fkey" FOREIGN KEY ("deposePar") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentVersion" ADD CONSTRAINT "DocumentVersion_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentVersion" ADD CONSTRAINT "DocumentVersion_deposePar_fkey" FOREIGN KEY ("deposePar") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccesDocument" ADD CONSTRAINT "AccesDocument_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccesDocument" ADD CONSTRAINT "AccesDocument_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "DocumentVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccesDocument" ADD CONSTRAINT "AccesDocument_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

