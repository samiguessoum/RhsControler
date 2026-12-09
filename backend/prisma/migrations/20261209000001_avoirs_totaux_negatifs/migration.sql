-- Avoirs enregistrés avec un total à 0 alors que leurs lignes sont négatives
-- (le calcul ramenait tout total négatif à 0). On recalcule le total à partir des lignes,
-- avec la même règle que l'application : remise sur les montants absolus, puis signe négatif.
WITH sommes AS (
  SELECT l."factureId" AS id,
         abs(sum(l."totalHT"))  AS brut_ht,
         abs(sum(l."totalTVA")) AS brut_tva
  FROM "FactureLigne" l
  GROUP BY l."factureId"
  HAVING sum(l."totalHT") < 0
),
calcul AS (
  SELECT f.id,
         s.brut_ht,
         s.brut_tva,
         greatest(s.brut_ht - CASE
           WHEN coalesce(f."remiseGlobalMontant", 0) > 0 THEN f."remiseGlobalMontant"
           WHEN coalesce(f."remiseGlobalPct", 0) > 0 THEN s.brut_ht * f."remiseGlobalPct" / 100
           ELSE 0 END, 0) AS ht
  FROM "Facture" f
  JOIN sommes s ON s.id = f.id
  WHERE f."type" = 'AVOIR' AND f."totalHT" = 0 AND f."totalTTC" = 0
)
UPDATE "Facture" f
SET "totalHT"  = -c.ht,
    "totalTVA" = -(CASE WHEN c.brut_ht > 0 THEN c.brut_tva * c.ht / c.brut_ht ELSE 0 END),
    "totalTTC" = -(c.ht + CASE WHEN c.brut_ht > 0 THEN c.brut_tva * c.ht / c.brut_ht ELSE 0 END),
    "updatedAt" = now()
FROM calcul c
WHERE f.id = c.id;
