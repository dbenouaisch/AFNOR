-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "actionId" UUID;

-- CreateIndex
CREATE INDEX "Document_actionId_idx" ON "Document"("actionId");

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "Action"("id") ON DELETE SET NULL ON UPDATE CASCADE;

