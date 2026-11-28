-- CreateTable
CREATE TABLE "Mesure" (
    "id" UUID NOT NULL,
    "regleId" UUID NOT NULL,
    "centreId" UUID NOT NULL,
    "jour" DATE NOT NULL,
    "numerateur" INTEGER NOT NULL,
    "denominateur" INTEGER NOT NULL,
    "simulee" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Mesure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Evaluation" (
    "id" UUID NOT NULL,
    "regleId" UUID NOT NULL,
    "centreId" UUID NOT NULL,
    "jour" DATE NOT NULL,
    "numerateur" INTEGER NOT NULL,
    "denominateur" INTEGER NOT NULL,
    "tauxPct" DECIMAL(5,2),
    "fenetreJours" INTEGER NOT NULL,
    "suspendue" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Evaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Score" (
    "id" UUID NOT NULL,
    "centreId" UUID NOT NULL,
    "engagementId" UUID,
    "jour" DATE NOT NULL,
    "valeurPct" DECIMAL(5,2) NOT NULL,

    CONSTRAINT "Score_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Mesure_centreId_jour_idx" ON "Mesure"("centreId", "jour");

-- CreateIndex
CREATE UNIQUE INDEX "Mesure_regleId_centreId_jour_key" ON "Mesure"("regleId", "centreId", "jour");

-- CreateIndex
CREATE INDEX "Evaluation_centreId_jour_idx" ON "Evaluation"("centreId", "jour");

-- CreateIndex
CREATE UNIQUE INDEX "Evaluation_regleId_centreId_jour_key" ON "Evaluation"("regleId", "centreId", "jour");

-- CreateIndex
CREATE INDEX "Score_centreId_jour_idx" ON "Score"("centreId", "jour");

-- CreateIndex
CREATE INDEX "Score_jour_idx" ON "Score"("jour");

-- CreateIndex
CREATE UNIQUE INDEX "Score_centreId_engagementId_jour_key" ON "Score"("centreId", "engagementId", "jour");

-- AddForeignKey
ALTER TABLE "Mesure" ADD CONSTRAINT "Mesure_regleId_fkey" FOREIGN KEY ("regleId") REFERENCES "Regle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mesure" ADD CONSTRAINT "Mesure_centreId_fkey" FOREIGN KEY ("centreId") REFERENCES "Centre"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_regleId_fkey" FOREIGN KEY ("regleId") REFERENCES "Regle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_centreId_fkey" FOREIGN KEY ("centreId") REFERENCES "Centre"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Score" ADD CONSTRAINT "Score_centreId_fkey" FOREIGN KEY ("centreId") REFERENCES "Centre"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Score" ADD CONSTRAINT "Score_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "Engagement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

