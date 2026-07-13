-- CreateEnum
CREATE TYPE "Role" AS ENUM ('AGENT_CREDIT', 'ANALYSTE', 'ADMIN_INSTITUTION', 'SUPER_ADMIN');

-- CreateEnum
CREATE TYPE "Source" AS ENUM ('FORMULAIRE', 'IMPORT');

-- CreateEnum
CREATE TYPE "Statut" AS ENUM ('EN_ATTENTE', 'SCORE', 'APPROUVE', 'REJETE', 'EN_REVISION');

-- CreateTable
CREATE TABLE "institutions" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "seuils" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "institutions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "profiles" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clients" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "referenceExterne" TEXT,
    "nom" TEXT NOT NULL,
    "revenusMensuels" DOUBLE PRECISION NOT NULL,
    "chargesMensuelles" DOUBLE PRECISION NOT NULL,
    "historiquePaiement" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credit_applications" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "source" "Source" NOT NULL,
    "statut" "Statut" NOT NULL DEFAULT 'EN_ATTENTE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credit_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scores" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "classeRisque" TEXT NOT NULL,
    "probaGood" DOUBLE PRECISION NOT NULL,
    "probaStandard" DOUBLE PRECISION NOT NULL,
    "probaPoor" DOUBLE PRECISION NOT NULL,
    "recommandation" TEXT NOT NULL,
    "modelVersion" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "scores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "explanations" (
    "id" TEXT NOT NULL,
    "scoreId" TEXT NOT NULL,
    "texteFr" TEXT NOT NULL,
    "facteursCles" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "explanations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bulk_imports" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "uploadedBy" TEXT NOT NULL,
    "fichierOriginal" TEXT NOT NULL,
    "statut" TEXT NOT NULL DEFAULT 'en_attente',
    "nbLignesTotal" INTEGER NOT NULL DEFAULT 0,
    "nbSucces" INTEGER NOT NULL DEFAULT 0,
    "nbErreurs" INTEGER NOT NULL DEFAULT 0,
    "erreursDetail" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bulk_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entite" TEXT NOT NULL,
    "entiteId" TEXT NOT NULL,
    "donneesAvant" JSONB,
    "donneesApres" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "profiles_institutionId_idx" ON "profiles"("institutionId");

-- CreateIndex
CREATE INDEX "clients_institutionId_idx" ON "clients"("institutionId");

-- CreateIndex
CREATE INDEX "credit_applications_institutionId_idx" ON "credit_applications"("institutionId");

-- CreateIndex
CREATE INDEX "credit_applications_clientId_idx" ON "credit_applications"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "scores_applicationId_key" ON "scores"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "explanations_scoreId_key" ON "explanations"("scoreId");

-- CreateIndex
CREATE INDEX "bulk_imports_institutionId_idx" ON "bulk_imports"("institutionId");

-- CreateIndex
CREATE INDEX "audit_logs_entite_entiteId_idx" ON "audit_logs"("entite", "entiteId");

-- AddForeignKey
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clients" ADD CONSTRAINT "clients_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_applications" ADD CONSTRAINT "credit_applications_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_applications" ADD CONSTRAINT "credit_applications_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scores" ADD CONSTRAINT "scores_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "credit_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "explanations" ADD CONSTRAINT "explanations_scoreId_fkey" FOREIGN KEY ("scoreId") REFERENCES "scores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bulk_imports" ADD CONSTRAINT "bulk_imports_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bulk_imports" ADD CONSTRAINT "bulk_imports_uploadedBy_fkey" FOREIGN KEY ("uploadedBy") REFERENCES "profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
