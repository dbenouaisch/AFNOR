-- AlterTable
ALTER TABLE "Centre" ADD COLUMN "code" TEXT,
ADD COLUMN "adresse" TEXT,
ADD COLUMN "codePostal" TEXT,
ADD COLUMN "telephone" TEXT;

-- CreateTable
CREATE TABLE "Franchise" (
    "id" UUID NOT NULL,
    "utilisateurId" UUID,
    "emailInvite" TEXT,
    "nomProvisoire" TEXT,
    "prenomProvisoire" TEXT,
    "telephone" TEXT,
    "notes" TEXT,
    "entreeLe" DATE,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Franchise_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Possession" (
    "id" UUID NOT NULL,
    "franchiseId" UUID NOT NULL,
    "centreId" UUID NOT NULL,
    "debut" DATE NOT NULL,
    "fin" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Possession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Centre_code_key" ON "Centre"("code");
CREATE UNIQUE INDEX "Franchise_utilisateurId_key" ON "Franchise"("utilisateurId");
CREATE INDEX "Franchise_emailInvite_idx" ON "Franchise"("emailInvite");
CREATE INDEX "Possession_franchiseId_idx" ON "Possession"("franchiseId");
CREATE INDEX "Possession_centreId_idx" ON "Possession"("centreId");
-- Un centre n'a jamais deux propriétaires actuels.
CREATE UNIQUE INDEX "Possession_centre_ouverte_key" ON "Possession"("centreId") WHERE "fin" IS NULL;

-- AddForeignKey
ALTER TABLE "Franchise" ADD CONSTRAINT "Franchise_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Possession" ADD CONSTRAINT "Possession_franchiseId_fkey" FOREIGN KEY ("franchiseId") REFERENCES "Franchise"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Possession" ADD CONSTRAINT "Possession_centreId_fkey" FOREIGN KEY ("centreId") REFERENCES "Centre"("id") ON DELETE CASCADE ON UPDATE CASCADE;
