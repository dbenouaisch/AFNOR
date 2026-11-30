-- CreateTable
CREATE TABLE "InvitationSiege" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "roleGlobal" "RoleGlobal" NOT NULL,
    "regionId" UUID,
    "inviteParId" UUID NOT NULL,
    "jetonHash" TEXT NOT NULL,
    "statut" "StatutInvitation" NOT NULL DEFAULT 'ENVOYEE',
    "expireLe" TIMESTAMP(3) NOT NULL,
    "accepteeLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvitationSiege_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InvitationSiege_jetonHash_key" ON "InvitationSiege"("jetonHash");
CREATE INDEX "InvitationSiege_email_idx" ON "InvitationSiege"("email");
CREATE INDEX "InvitationSiege_inviteParId_idx" ON "InvitationSiege"("inviteParId");

-- AddForeignKey
ALTER TABLE "InvitationSiege" ADD CONSTRAINT "InvitationSiege_inviteParId_fkey" FOREIGN KEY ("inviteParId") REFERENCES "Utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;
