-- Numérotation des dispositifs par zone (option par site)
ALTER TABLE "Site" ADD COLUMN "numerotationParZone" BOOLEAN NOT NULL DEFAULT false;

-- L'unicité passe de « par version de zoning » à « par zone » ; les données existantes la respectent déjà
DROP INDEX IF EXISTS "MonitoringDevice_zoningVersionId_type_displayNumber_key";
CREATE UNIQUE INDEX "MonitoringDevice_zoneId_type_displayNumber_key" ON "MonitoringDevice"("zoneId", "type", "displayNumber");
CREATE INDEX "MonitoringDevice_zoningVersionId_type_displayNumber_idx" ON "MonitoringDevice"("zoningVersionId", "type", "displayNumber");
