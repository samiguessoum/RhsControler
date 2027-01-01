-- « Ville des documents » : Alger par défaut, y compris pour les paramètres déjà enregistrés
ALTER TABLE "CompanySettings" ALTER COLUMN "villeDocuments" SET DEFAULT 'Alger';
UPDATE "CompanySettings" SET "villeDocuments" = 'Alger' WHERE "villeDocuments" IS NULL OR btrim("villeDocuments") = '';
