-- CreateEnum
CREATE TYPE "GoFastAuthorType" AS ENUM ('STAFF', 'ATHLETE', 'COACH');

-- CreateEnum
CREATE TYPE "GoFastPublishingStatus" AS ENUM ('draft', 'usergenerated', 'published');

-- race_registry: authorship + publishing; drop isActive
ALTER TABLE "race_registry" ADD COLUMN "authorType" "GoFastAuthorType",
ADD COLUMN "authorId" TEXT,
ADD COLUMN "publishingStatus" "GoFastPublishingStatus" NOT NULL DEFAULT 'published';

UPDATE "race_registry"
SET "authorType" = 'STAFF',
    "publishingStatus" = CASE WHEN "isActive" = false THEN 'draft'::"GoFastPublishingStatus" ELSE 'published'::"GoFastPublishingStatus" END;

ALTER TABLE "race_registry" DROP COLUMN "isActive";

CREATE INDEX "race_registry_publishingStatus_idx" ON "race_registry"("publishingStatus");

-- workout_catalogue: authorship + publishing + coefficients; drop owner columns
ALTER TABLE "workout_catalogue" ADD COLUMN "authorType" "GoFastAuthorType",
ADD COLUMN "authorId" TEXT,
ADD COLUMN "publishingStatus" "GoFastPublishingStatus" NOT NULL DEFAULT 'published',
ADD COLUMN "derivedFromCatalogueId" TEXT,
ADD COLUMN "aerobicCoefficient" DOUBLE PRECISION,
ADD COLUMN "intensityCoefficient" DOUBLE PRECISION,
ADD COLUMN "intensitySustainCoefficient" DOUBLE PRECISION,
ADD COLUMN "aggregateIntensityCoefficient" DOUBLE PRECISION;

UPDATE "workout_catalogue"
SET "authorType" = 'ATHLETE',
    "authorId" = "ownerAthleteId",
    "publishingStatus" = 'usergenerated'::"GoFastPublishingStatus"
WHERE "ownerAthleteId" IS NOT NULL;

UPDATE "workout_catalogue"
SET "authorType" = 'COACH',
    "authorId" = "ownerCoachId",
    "publishingStatus" = 'usergenerated'::"GoFastPublishingStatus"
WHERE "ownerCoachId" IS NOT NULL;

UPDATE "workout_catalogue"
SET "authorType" = 'STAFF',
    "publishingStatus" = 'published'::"GoFastPublishingStatus"
WHERE "ownerAthleteId" IS NULL AND "ownerCoachId" IS NULL;

ALTER TABLE "workout_catalogue" DROP CONSTRAINT IF EXISTS "workout_catalogue_ownerAthleteId_fkey";
ALTER TABLE "workout_catalogue" DROP CONSTRAINT IF EXISTS "workout_catalogue_ownerCoachId_fkey";
DROP INDEX IF EXISTS "workout_catalogue_ownerAthleteId_idx";
DROP INDEX IF EXISTS "workout_catalogue_ownerCoachId_idx";
ALTER TABLE "workout_catalogue" DROP COLUMN "ownerAthleteId",
DROP COLUMN "ownerCoachId";

CREATE INDEX "workout_catalogue_authorType_authorId_idx" ON "workout_catalogue"("authorType", "authorId");
CREATE INDEX "workout_catalogue_publishingStatus_idx" ON "workout_catalogue"("publishingStatus");
CREATE INDEX "workout_catalogue_derivedFromCatalogueId_idx" ON "workout_catalogue"("derivedFromCatalogueId");

ALTER TABLE "workout_catalogue" ADD CONSTRAINT "workout_catalogue_derivedFromCatalogueId_fkey" FOREIGN KEY ("derivedFromCatalogueId") REFERENCES "workout_catalogue"("id") ON DELETE SET NULL ON UPDATE CASCADE;