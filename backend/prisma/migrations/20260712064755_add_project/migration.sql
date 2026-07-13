-- AlterTable
ALTER TABLE "bulk_imports" ADD COLUMN     "projectId" TEXT,
ADD COLUMN     "prompt" TEXT;

-- AlterTable
ALTER TABLE "credit_applications" ADD COLUMN     "projectId" TEXT;

-- CreateTable
CREATE TABLE "projects" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "description" TEXT,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projects_institutionId_ownerId_idx" ON "projects"("institutionId", "ownerId");

-- CreateIndex
CREATE INDEX "projects_ownerId_archived_idx" ON "projects"("ownerId", "archived");

-- CreateIndex
CREATE INDEX "bulk_imports_projectId_idx" ON "bulk_imports"("projectId");

-- CreateIndex
CREATE INDEX "credit_applications_projectId_idx" ON "credit_applications"("projectId");

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_applications" ADD CONSTRAINT "credit_applications_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bulk_imports" ADD CONSTRAINT "bulk_imports_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
