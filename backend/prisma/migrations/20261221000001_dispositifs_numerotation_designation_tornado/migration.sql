-- Types de dispositifs : numérotation affichée ou non, désignation dans les rapports Excel
ALTER TABLE "DeviceTypeConfig" ADD COLUMN "numerote" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "DeviceTypeConfig" ADD COLUMN "designationExcel" TEXT;

-- Goliath (contrôle OK / Pas OK) : plus de numéro
UPDATE "DeviceTypeConfig" SET "numerote" = false WHERE "mode" = 'GOLIATH';

-- Nouveau dispositif Tornado (contrôle OK / Pas OK, sans numéro, hors tendances)
INSERT INTO "DeviceTypeConfig" ("id", "code", "label", "abreviation", "emoji", "color", "mode", "inclureTendances", "numerote", "actif", "ordre", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, 'TORNADO', 'Tornado', 'TOR', '🌪️', '#0891b2', 'GOLIATH', false, false, true,
       COALESCE((SELECT MAX("ordre") FROM "DeviceTypeConfig"), 0) + 1, now(), now()
WHERE NOT EXISTS (SELECT 1 FROM "DeviceTypeConfig" WHERE "code" = 'TORNADO');
