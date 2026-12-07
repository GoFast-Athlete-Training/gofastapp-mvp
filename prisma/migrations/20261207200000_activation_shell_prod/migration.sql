-- CreateEnum
CREATE TYPE "BrandActivationOrigin" AS ENUM ('CLAIMED', 'CREATED');

-- CreateTable
CREATE TABLE "activation_opportunities" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "gsmActivationId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "proposedDay" TEXT,
    "city" TEXT,
    "state" TEXT,
    "regionSlug" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PROPOSED',
    "snapRaceName" TEXT,
    "coordinatorName" TEXT,
    "estimatedRunMileage" DOUBLE PRECISION,
    "leadSponsorName" TEXT,
    "raceRegistryId" TEXT,
    "seededCityRunId" TEXT,
    "seededAt" TIMESTAMP(3),
    "imprintedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "activation_opportunities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "brand_activations" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "brandUserId" TEXT NOT NULL,
    "origin" "BrandActivationOrigin" NOT NULL,
    "opportunityId" TEXT,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "proposedDay" TEXT,
    "city" TEXT,
    "state" TEXT,
    "regionSlug" TEXT,
    "linkedClubs" JSONB NOT NULL DEFAULT '[]',
    "companyDisplayName" TEXT,
    "companySlug" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "brand_activations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "activation_opportunities_slug_key" ON "activation_opportunities"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "activation_opportunities_gsmActivationId_key" ON "activation_opportunities"("gsmActivationId");

-- CreateIndex
CREATE INDEX "activation_opportunities_proposedDay_idx" ON "activation_opportunities"("proposedDay");

-- CreateIndex
CREATE INDEX "activation_opportunities_status_idx" ON "activation_opportunities"("status");

-- CreateIndex
CREATE INDEX "activation_opportunities_raceRegistryId_idx" ON "activation_opportunities"("raceRegistryId");

-- CreateIndex
CREATE UNIQUE INDEX "brand_activations_slug_key" ON "brand_activations"("slug");

-- CreateIndex
CREATE INDEX "brand_activations_companyId_idx" ON "brand_activations"("companyId");

-- CreateIndex
CREATE INDEX "brand_activations_origin_idx" ON "brand_activations"("origin");

-- CreateIndex
CREATE UNIQUE INDEX "brand_activations_companyId_opportunityId_key" ON "brand_activations"("companyId", "opportunityId");

-- CreateIndex
CREATE INDEX "club_activations_opportunityId_idx" ON "club_activations"("opportunityId");

-- AddForeignKey
ALTER TABLE "activation_opportunities" ADD CONSTRAINT "activation_opportunities_raceRegistryId_fkey" FOREIGN KEY ("raceRegistryId") REFERENCES "race_registry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activation_opportunities" ADD CONSTRAINT "activation_opportunities_seededCityRunId_fkey" FOREIGN KEY ("seededCityRunId") REFERENCES "city_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "brand_activations" ADD CONSTRAINT "brand_activations_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "activation_opportunities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_activations" ADD CONSTRAINT "club_activations_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "activation_opportunities"("id") ON DELETE SET NULL ON UPDATE CASCADE;