-- BP : numéro d'identification affiché sur les documents (entreprise et clients)
ALTER TABLE "CompanySettings" ADD COLUMN "bp" TEXT;
ALTER TABLE "Client" ADD COLUMN "siegeBP" TEXT;

-- Avoir : lien vers la facture d'origine
ALTER TABLE "Facture" ADD COLUMN "factureOrigineId" TEXT;
ALTER TABLE "Facture" ADD CONSTRAINT "Facture_factureOrigineId_fkey"
  FOREIGN KEY ("factureOrigineId") REFERENCES "Facture"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Facture_factureOrigineId_idx" ON "Facture"("factureOrigineId");

-- Reprise des avoirs existants : la facture d'origine était notée « Avoir sur facture <ref> » dans les notes
UPDATE "Facture" a
SET "factureOrigineId" = f."id"
FROM "Facture" f
WHERE a."type" = 'AVOIR'
  AND a."factureOrigineId" IS NULL
  AND a."notes" ~ '^Avoir sur facture '
  AND f."ref" = btrim(substring(split_part(a."notes", E'\n', 1) FROM '^Avoir sur facture (.+)$'), E' \t\r')
  AND f."clientId" = a."clientId";

-- La mention n'est plus nécessaire dans les notes une fois le lien établi
UPDATE "Facture"
SET "notes" = NULLIF(btrim(regexp_replace("notes", '^Avoir sur facture [^\n]*\n?', '')), '')
WHERE "type" = 'AVOIR' AND "factureOrigineId" IS NOT NULL AND "notes" ~ '^Avoir sur facture ';
