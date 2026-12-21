-- Encaissements de factures des années précédentes (régularisation de la G50)
CREATE TABLE "EncaissementAnterieur" (
    "id" TEXT NOT NULL,
    "clientId" TEXT,
    "clientNom" TEXT,
    "referenceFacture" TEXT NOT NULL,
    "dateFacture" TIMESTAMP(3),
    "dateEncaissement" TIMESTAMP(3) NOT NULL,
    "nature" TEXT NOT NULL DEFAULT 'PRESTATION',
    "mode" TEXT,
    "montantTTC" DOUBLE PRECISION NOT NULL,
    "tauxTVA" DOUBLE PRECISION NOT NULL DEFAULT 19,
    "montantHT" DOUBLE PRECISION NOT NULL,
    "montantTVA" DOUBLE PRECISION NOT NULL,
    "droitTimbre" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "EncaissementAnterieur_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "EncaissementAnterieur_dateEncaissement_idx" ON "EncaissementAnterieur"("dateEncaissement");
ALTER TABLE "EncaissementAnterieur" ADD CONSTRAINT "EncaissementAnterieur_clientId_fkey"
    FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "EncaissementAnterieur" ADD CONSTRAINT "EncaissementAnterieur_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
