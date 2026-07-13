-- AlterTable
ALTER TABLE "credit_applications" ADD COLUMN     "bulkImportId" TEXT;

-- CreateIndex
CREATE INDEX "credit_applications_bulkImportId_idx" ON "credit_applications"("bulkImportId");

-- AddForeignKey
ALTER TABLE "credit_applications" ADD CONSTRAINT "credit_applications_bulkImportId_fkey" FOREIGN KEY ("bulkImportId") REFERENCES "bulk_imports"("id") ON DELETE SET NULL ON UPDATE CASCADE;
