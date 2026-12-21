-- Historique des fiches terrain (validation, annulation de validation, corrections après validation…)
CREATE TABLE "FieldInterventionEvent" (
    "id" TEXT NOT NULL,
    "fieldInterventionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "details" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FieldInterventionEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "FieldInterventionEvent_fieldInterventionId_idx" ON "FieldInterventionEvent"("fieldInterventionId");
ALTER TABLE "FieldInterventionEvent" ADD CONSTRAINT "FieldInterventionEvent_fieldInterventionId_fkey"
    FOREIGN KEY ("fieldInterventionId") REFERENCES "FieldIntervention"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FieldInterventionEvent" ADD CONSTRAINT "FieldInterventionEvent_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Reprise : validations déjà faites
INSERT INTO "FieldInterventionEvent" ("id", "fieldInterventionId", "userId", "action", "details", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, "id", "validatedById", 'VALIDATION', NULL, "validatedAt", "validatedAt"
FROM "FieldIntervention"
WHERE "statut" = 'VALIDATED' AND "validatedById" IS NOT NULL AND "validatedAt" IS NOT NULL;

-- Rapports : trace de la dernière mise à jour (plus de nouvelle version à chaque génération)
ALTER TABLE "FieldReport" ADD COLUMN "misAJourParId" TEXT;
ALTER TABLE "FieldReport" ADD COLUMN "misAJourLe" TIMESTAMP(3);
ALTER TABLE "FieldReport" ADD CONSTRAINT "FieldReport_misAJourParId_fkey"
    FOREIGN KEY ("misAJourParId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
