-- Run Huddle: phase + participation on shared activation row
CREATE TYPE "RunHuddlePhase" AS ENUM ('OPPORTUNITY', 'LIVE', 'CANCELLED', 'COMPLETED');

ALTER TABLE "activation_opportunities"
ADD COLUMN "phase" "RunHuddlePhase" NOT NULL DEFAULT 'OPPORTUNITY',
ADD COLUMN "leadSponsorBrandId" TEXT,
ADD COLUMN "coordinatorRunClubId" TEXT,
ADD COLUMN "participatingBrands" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN "participatingClubs" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN "linkedClubs" JSONB NOT NULL DEFAULT '[]';

CREATE INDEX "activation_opportunities_phase_idx" ON "activation_opportunities"("phase");
CREATE INDEX "activation_opportunities_leadSponsorBrandId_idx" ON "activation_opportunities"("leadSponsorBrandId");

-- Map legacy status into phase where obvious
UPDATE "activation_opportunities"
SET "phase" = 'LIVE'
WHERE UPPER("status") IN ('LIVE', 'CONFIRMED', 'PUBLISHED');

UPDATE "activation_opportunities"
SET "phase" = 'CANCELLED'
WHERE UPPER("status") = 'CANCELLED';

UPDATE "activation_opportunities"
SET "phase" = 'COMPLETED'
WHERE UPPER("status") = 'COMPLETED';