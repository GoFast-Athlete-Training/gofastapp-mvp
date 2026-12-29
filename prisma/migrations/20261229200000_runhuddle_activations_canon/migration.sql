-- Run Huddle activations canon: rename table, new axes, drop claim shells and auto-seed.

CREATE TYPE "RunHuddleVisibility" AS ENUM ('draft', 'published');
CREATE TYPE "RunHuddleLifecycle" AS ENUM ('draft', 'stakeholdershare', 'committed', 'completed', 'cancelled');
CREATE TYPE "RunHuddleAuthorType" AS ENUM ('STAFF', 'BRAND', 'CLUB');
CREATE TYPE "RunHuddleAuthorshipBoundary" AS ENUM ('staffgenerated', 'usergenerated');

ALTER TABLE "activation_opportunities" RENAME TO "runhuddle_activations";

ALTER TABLE "runhuddle_activations"
  ADD COLUMN "visibility" "RunHuddleVisibility" NOT NULL DEFAULT 'draft',
  ADD COLUMN "lifecycle" "RunHuddleLifecycle" NOT NULL DEFAULT 'draft',
  ADD COLUMN "authorType" "RunHuddleAuthorType" NOT NULL DEFAULT 'STAFF',
  ADD COLUMN "authorId" TEXT,
  ADD COLUMN "authorshipBoundary" "RunHuddleAuthorshipBoundary" NOT NULL DEFAULT 'staffgenerated';

UPDATE "runhuddle_activations"
SET "lifecycle" = 'cancelled'
WHERE "phase" = 'CANCELLED';

UPDATE "runhuddle_activations"
SET "lifecycle" = 'completed'
WHERE "phase" = 'COMPLETED' AND "lifecycle" = 'draft';

UPDATE "runhuddle_activations"
SET "lifecycle" = 'committed'
WHERE "phase" = 'LIVE' AND "lifecycle" = 'draft';

UPDATE "runhuddle_activations"
SET "lifecycle" = 'stakeholdershare'
WHERE "phase" = 'OPPORTUNITY' AND "lifecycle" = 'draft';

UPDATE "runhuddle_activations"
SET "visibility" = 'published'
WHERE "phase" IN ('LIVE', 'COMPLETED')
   OR UPPER("status") IN ('PUBLISHED', 'CONFIRMED', 'LIVE');

UPDATE "runhuddle_activations"
SET "authorType" = 'BRAND',
    "authorshipBoundary" = 'usergenerated',
    "authorId" = "createdByBrandId"
WHERE "createdByKind" = 'BRAND';

ALTER TABLE "runhuddle_activations" DROP CONSTRAINT IF EXISTS "activation_opportunities_seededCityRunId_fkey";
ALTER TABLE "runhuddle_activations" DROP COLUMN IF EXISTS "seededCityRunId";
ALTER TABLE "runhuddle_activations" DROP COLUMN IF EXISTS "seededAt";
ALTER TABLE "runhuddle_activations" DROP COLUMN IF EXISTS "phase";
ALTER TABLE "runhuddle_activations" DROP COLUMN IF EXISTS "status";
ALTER TABLE "runhuddle_activations" DROP COLUMN IF EXISTS "createdByKind";
ALTER TABLE "runhuddle_activations" DROP COLUMN IF EXISTS "createdByBrandId";

DROP TABLE IF EXISTS "brand_activations";
DROP TABLE IF EXISTS "club_activations";

DROP TYPE IF EXISTS "RunHuddlePhase";
DROP TYPE IF EXISTS "ActivationCreatedByKind";
DROP TYPE IF EXISTS "BrandActivationOrigin";
DROP TYPE IF EXISTS "ClubActivationOrigin";

DROP INDEX IF EXISTS "activation_opportunities_status_idx";
DROP INDEX IF EXISTS "activation_opportunities_phase_idx";
DROP INDEX IF EXISTS "activation_opportunities_createdByBrandId_idx";

CREATE INDEX "runhuddle_activations_visibility_idx" ON "runhuddle_activations"("visibility");
CREATE INDEX "runhuddle_activations_lifecycle_idx" ON "runhuddle_activations"("lifecycle");
CREATE INDEX "runhuddle_activations_authorType_authorId_idx" ON "runhuddle_activations"("authorType", "authorId");