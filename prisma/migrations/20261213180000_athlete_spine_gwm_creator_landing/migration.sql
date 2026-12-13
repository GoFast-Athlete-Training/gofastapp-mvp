-- Athlete spine + isGoFastWithMe + creator_landing rename

ALTER TABLE "Athlete" RENAME COLUMN "isGoFastContainer" TO "isGoFastWithMe";

ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "tagline" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "aboutMe" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "whyIRun" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "coverPhotoUrl" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "publicSlug" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "dailyTrainingShoes" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "speedTrainingShoes" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "racingShoes" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "runningWatch" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "runningApparel" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "gels" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "hydration" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "nutrition" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "recoveryGear" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "favoritePreRaceMeal" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "favoritePostRunFood" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "favoritePlaceToRun" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "dreamRace" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "halfMarathonsCompleted" INTEGER;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "marathonsCompleted" INTEGER;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "ultrasCompleted" INTEGER;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "bostonMarathonsCompleted" INTEGER;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "longestRaceCompleted" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "yearsRunning" INTEGER;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "milePR" INTEGER;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "fiveKPR" INTEGER;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "tenKPR" INTEGER;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "halfMarathonPR" INTEGER;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "marathonPR" INTEGER;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "athleticAccomplishments" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "ageRange" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "geographicMarket" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "occupation" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "instagramFollowers" INTEGER;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "instagramEngagementRate" DOUBLE PRECISION;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "instagramAverageReach" INTEGER;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "audienceAgeDistribution" JSONB;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "audienceGenderDistribution" JSONB;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "audienceGeography" JSONB;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "audienceInterests" JSONB;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "audiencePositioning" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "validatedPositioning" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "expressedPositioning" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "marketValuePositioning" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "suggestedPositioning" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "openToPartnerships" BOOLEAN;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "managementCompany" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "commercialContactName" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "commercialContactEmail" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "commercialProfilePublished" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS "Athlete_publicSlug_key" ON "Athlete"("publicSlug");

ALTER TABLE "gofast_with_me" RENAME TO "creator_landing";

-- Spine backfill from creator_landing + bio
UPDATE "Athlete" a
SET
  "aboutMe" = COALESCE(a."aboutMe", NULLIF(TRIM(a."bio"), ''), NULLIF(TRIM(cl."gofastWithMeBio"), '')),
  "tagline" = COALESCE(a."tagline", NULLIF(TRIM(cl."welcome"), '')),
  "coverPhotoUrl" = COALESCE(a."coverPhotoUrl", NULLIF(TRIM(a."myBestRunPhotoURL"), ''), NULLIF(TRIM(cl."gofastWithMePhotoUrl"), '')),
  "athleticAccomplishments" = COALESCE(a."athleticAccomplishments", NULLIF(TRIM(cl."myAchievements"), ''))
FROM "creator_landing" cl
WHERE cl."athleteId" = a.id;

UPDATE "Athlete" a
SET "publicSlug" = cl."gofastSlugSnapshot"
FROM "creator_landing" cl
WHERE cl."athleteId" = a.id
  AND cl."slugUsesHandle" = false
  AND a."publicSlug" IS NULL;

UPDATE "Athlete" a
SET "isGoFastWithMe" = true
WHERE a."isGoFastWithMe" = false
  AND (
    EXISTS (SELECT 1 FROM "creator_landing" cl WHERE cl."athleteId" = a.id)
    OR EXISTS (SELECT 1 FROM "gfwm_athlete" g WHERE g."athleteId" = a.id)
  );