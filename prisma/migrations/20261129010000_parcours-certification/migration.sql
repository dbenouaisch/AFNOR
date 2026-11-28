-- CreateEnum
CREATE TYPE "EtapeCertification" AS ENUM ('AUTO_EVALUATION', 'RECEVABILITE', 'AUDIT_SUR_SITE', 'RAPPORT', 'CERTIFICAT', 'AUDITS_SUIVI');
-- CreateEnum
CREATE TYPE "StatutEtape" AS ENUM ('FAIT', 'EN_COURS', 'A_VENIR');
-- CreateTable
CREATE TABLE "EtapeParcours" (
    "centreId" UUID NOT NULL,
    "etape" "EtapeCertification" NOT NULL,
    "statut" "StatutEtape" NOT NULL,
    "date" DATE,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "EtapeParcours_pkey" PRIMARY KEY ("centreId","etape")
);
-- AddForeignKey
ALTER TABLE "EtapeParcours" ADD CONSTRAINT "EtapeParcours_centreId_fkey" FOREIGN KEY ("centreId") REFERENCES "Centre"("id") ON DELETE CASCADE ON UPDATE CASCADE;
