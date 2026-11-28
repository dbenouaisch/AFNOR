-- CreateEnum
CREATE TYPE "StatutInvitation" AS ENUM ('ENVOYEE', 'ACCEPTEE', 'ANNULEE');

-- CreateTable
CREATE TABLE "Invitation" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" "RoleCentre" NOT NULL,
    "centreIds" UUID[],
    "inviteParId" UUID NOT NULL,
    "jetonHash" TEXT NOT NULL,
    "statut" "StatutInvitation" NOT NULL DEFAULT 'ENVOYEE',
    "expireLe" TIMESTAMP(3) NOT NULL,
    "accepteeLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_jetonHash_key" ON "Invitation"("jetonHash");

-- CreateIndex
CREATE INDEX "Invitation_email_idx" ON "Invitation"("email");

-- CreateIndex
CREATE INDEX "Invitation_inviteParId_idx" ON "Invitation"("inviteParId");

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_inviteParId_fkey" FOREIGN KEY ("inviteParId") REFERENCES "Utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

