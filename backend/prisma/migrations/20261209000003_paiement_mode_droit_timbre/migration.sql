-- Mode de paiement saisi (ESPECES, CHEQUE, ...) et droit de timbre perçu sur les paiements en espèces
ALTER TABLE "Paiement" ADD COLUMN "mode" TEXT;
ALTER TABLE "Paiement" ADD COLUMN "droitTimbre" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- Reprise : mode déduit du mode de paiement lié quand il existe
UPDATE "Paiement" p SET "mode" = CASE
    WHEN upper(m."code") IN ('ESP', 'ESPECES') THEN 'ESPECES'
    WHEN upper(m."code") IN ('CHQ', 'CHEQUE') THEN 'CHEQUE'
    WHEN upper(m."code") IN ('VIR', 'VIREMENT') THEN 'VIREMENT'
    WHEN upper(m."code") IN ('CB', 'CARTE') THEN 'CARTE'
    ELSE NULL END
FROM "ModePaiement" m
WHERE p."modePaiementId" = m."id" AND p."mode" IS NULL;
