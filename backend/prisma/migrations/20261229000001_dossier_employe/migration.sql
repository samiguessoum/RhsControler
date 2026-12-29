-- Dossier du personnel : documents RH par employé
CREATE TABLE "EmployeDocument" (
    "id" TEXT NOT NULL,
    "employeId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "titre" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "size" INTEGER,
    "mimeType" TEXT,
    "dateDocument" TIMESTAMP(3),
    "dateExpiration" TIMESTAMP(3),
    "commentaire" TEXT,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmployeDocument_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "EmployeDocument_employeId_idx" ON "EmployeDocument"("employeId");
CREATE INDEX "EmployeDocument_type_idx" ON "EmployeDocument"("type");
ALTER TABLE "EmployeDocument" ADD CONSTRAINT "EmployeDocument_employeId_fkey" FOREIGN KEY ("employeId") REFERENCES "Employe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EmployeDocument" ADD CONSTRAINT "EmployeDocument_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
