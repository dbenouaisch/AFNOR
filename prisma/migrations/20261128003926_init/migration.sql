-- CreateEnum
CREATE TYPE "CentreType" AS ENUM ('FRANCHISE', 'SUCCURSALE');

-- CreateTable
CREATE TABLE "Centre" (
    "id" UUID NOT NULL,
    "nom" TEXT NOT NULL,
    "type" "CentreType" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Centre_pkey" PRIMARY KEY ("id")
);
