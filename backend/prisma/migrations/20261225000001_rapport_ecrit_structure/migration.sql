-- Rapport écrit structuré (rubriques, listes, tableaux) produit en Word et en PDF
ALTER TABLE "FieldReport" ADD COLUMN "docxPath" TEXT;
ALTER TABLE "FieldReport" ADD COLUMN "contenuJson" JSONB;
