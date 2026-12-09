-- Montant TTC des avoirs imputés à chaque facture (reste à payer = TTC − avoirs − payé)
ALTER TABLE "Facture" ADD COLUMN "totalAvoirs" DOUBLE PRECISION NOT NULL DEFAULT 0;

UPDATE "Facture" f
SET "totalAvoirs" = s.total
FROM (
  SELECT a."factureOrigineId" AS id, sum(abs(a."totalTTC")) AS total
  FROM "Facture" a
  WHERE a."type" = 'AVOIR' AND a."factureOrigineId" IS NOT NULL
    AND a."statut" NOT IN ('BROUILLON', 'ANNULEE')
  GROUP BY a."factureOrigineId"
) s
WHERE f.id = s.id AND f."type" <> 'AVOIR';

-- Factures entièrement couvertes par avoirs et paiements encaissés : soldées
UPDATE "Facture"
SET "statut" = 'PAYEE'
WHERE "type" <> 'AVOIR'
  AND "statut" IN ('VALIDEE', 'EN_RETARD', 'PARTIELLEMENT_PAYEE', 'EN_ATTENTE_ENCAISSEMENT')
  AND "totalTTC" - "totalAvoirs" - "totalPaye" <= 0.005;

-- Un avoir ne passe jamais « en retard »
UPDATE "Facture" SET "statut" = 'VALIDEE' WHERE "type" = 'AVOIR' AND "statut" = 'EN_RETARD';
