-- AlterTable
ALTER TABLE "Utilisateur" ADD COLUMN     "changerMotDePasseRequis" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ReinitialisationMotDePasse" (
    "id" UUID NOT NULL,
    "utilisateurId" UUID NOT NULL,
    "jetonHash" TEXT NOT NULL,
    "expireLe" TIMESTAMP(3) NOT NULL,
    "utiliseLe" TIMESTAMP(3),
    "demandePar" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReinitialisationMotDePasse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReinitialisationMotDePasse_jetonHash_key" ON "ReinitialisationMotDePasse"("jetonHash");

-- CreateIndex
CREATE INDEX "ReinitialisationMotDePasse_utilisateurId_idx" ON "ReinitialisationMotDePasse"("utilisateurId");

-- AddForeignKey
ALTER TABLE "ReinitialisationMotDePasse" ADD CONSTRAINT "ReinitialisationMotDePasse_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

