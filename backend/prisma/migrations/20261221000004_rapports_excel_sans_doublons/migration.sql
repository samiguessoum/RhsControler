-- Plus de versions de rapports : on ne garde que le plus récent rapport Excel par site et par période
WITH classes AS (
  SELECT "id", "xlsxPath", "siteId",
         ROW_NUMBER() OVER (PARTITION BY "siteId", "dateDebut", "dateFin" ORDER BY "generatedAt" DESC) AS rang
  FROM "FieldReport"
  WHERE "xlsxPath" IS NOT NULL AND "siteId" IS NOT NULL AND "dateDebut" IS NOT NULL AND "dateFin" IS NOT NULL
),
doublons AS (SELECT * FROM classes WHERE rang > 1),
docs AS (
  DELETE FROM "SiteDocument" d USING doublons r WHERE d."siteId" = r."siteId" AND d."path" = r."xlsxPath"
)
DELETE FROM "FieldReport" f USING doublons r WHERE f."id" = r."id";
