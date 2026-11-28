-- CreateEnum
CREATE TYPE "TypeAudit" AS ENUM ('PROGRAMME', 'CIBLE');

-- CreateEnum
CREATE TYPE "StatutAudit" AS ENUM ('PLANIFIE', 'EN_COURS', 'CLOTURE', 'ANNULE');

-- CreateEnum
CREATE TYPE "StatutConstat" AS ENUM ('CONFORME', 'A_SURVEILLER', 'ECART', 'A_TRAITER');

-- CreateEnum
CREATE TYPE "VisibiliteNote" AS ENUM ('PARTAGEE', 'PRIVEE_QUALITE');

-- AlterTable
ALTER TABLE "AccesDocument" ADD COLUMN     "auditId" UUID;

-- CreateTable
CREATE TABLE "Audit" (
    "id" UUID NOT NULL,
    "centreId" UUID NOT NULL,
    "type" "TypeAudit" NOT NULL,
    "dateAudit" DATE NOT NULL,
    "controleurId" UUID NOT NULL,
    "statut" "StatutAudit" NOT NULL DEFAULT 'PLANIFIE',
    "ouvertLe" TIMESTAMP(3),
    "clotureLe" TIMESTAMP(3),
    "rapportDocumentId" UUID,
    "creePar" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Audit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PointAudit" (
    "id" UUID NOT NULL,
    "engagementId" UUID NOT NULL,
    "libelle" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "PointAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Constat" (
    "id" UUID NOT NULL,
    "auditId" UUID NOT NULL,
    "pointAuditId" UUID NOT NULL,
    "statut" "StatutConstat" NOT NULL DEFAULT 'A_TRAITER',
    "preRempliPar" TEXT,
    "confirmePar" UUID,
    "confirmeLe" TIMESTAMP(3),
    "tacheLibelle" TEXT,
    "tacheEcheance" DATE,

    CONSTRAINT "Constat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NoteAudit" (
    "id" UUID NOT NULL,
    "auditId" UUID NOT NULL,
    "engagementId" UUID NOT NULL,
    "auteurId" UUID NOT NULL,
    "texte" TEXT NOT NULL,
    "visibilite" "VisibiliteNote" NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NoteAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Audit_centreId_statut_idx" ON "Audit"("centreId", "statut");

-- CreateIndex
CREATE INDEX "Audit_controleurId_statut_idx" ON "Audit"("controleurId", "statut");

-- CreateIndex
CREATE INDEX "Audit_dateAudit_idx" ON "Audit"("dateAudit");

-- CreateIndex
CREATE UNIQUE INDEX "PointAudit_engagementId_libelle_key" ON "PointAudit"("engagementId", "libelle");

-- CreateIndex
CREATE UNIQUE INDEX "Constat_auditId_pointAuditId_key" ON "Constat"("auditId", "pointAuditId");

-- CreateIndex
CREATE INDEX "NoteAudit_auditId_idx" ON "NoteAudit"("auditId");

-- AddForeignKey
ALTER TABLE "Audit" ADD CONSTRAINT "Audit_centreId_fkey" FOREIGN KEY ("centreId") REFERENCES "Centre"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Audit" ADD CONSTRAINT "Audit_controleurId_fkey" FOREIGN KEY ("controleurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PointAudit" ADD CONSTRAINT "PointAudit_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "Engagement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Constat" ADD CONSTRAINT "Constat_auditId_fkey" FOREIGN KEY ("auditId") REFERENCES "Audit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Constat" ADD CONSTRAINT "Constat_pointAuditId_fkey" FOREIGN KEY ("pointAuditId") REFERENCES "PointAudit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoteAudit" ADD CONSTRAINT "NoteAudit_auditId_fkey" FOREIGN KEY ("auditId") REFERENCES "Audit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoteAudit" ADD CONSTRAINT "NoteAudit_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "Engagement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

