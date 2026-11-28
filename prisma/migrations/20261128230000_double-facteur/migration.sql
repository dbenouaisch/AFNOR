-- AlterTable
ALTER TABLE "Utilisateur" ADD COLUMN     "mfaActifLe" TIMESTAMP(3),
ADD COLUMN     "mfaCodesSecours" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "mfaDernierPas" INTEGER,
ADD COLUMN     "mfaSecret" TEXT;
