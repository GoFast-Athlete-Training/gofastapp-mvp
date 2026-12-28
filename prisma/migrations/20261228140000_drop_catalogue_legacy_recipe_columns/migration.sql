-- Catalogue structure now lives only on workoutBody. Recipe columns are dropped.

ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "segmentPaceDist";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "warmupFraction";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "workFraction";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "cooldownFraction";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "workBaseReps";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "workBaseRepMeters";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "recoveryDistanceMeters";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "recoveryDurationSeconds";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "warmupMiles";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "warmupPaceOffsetSecPerMile";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "cooldownMiles";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "cooldownPaceOffsetSecPerMile";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "workBaseMiles";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "workPaceOffsetSecPerMile";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "workBasePaceOffsetSecPerMile";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "recoveryPaceOffsetSecPerMile";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "mpFraction";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "mpBlockPosition";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "mpBlockProgression";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "mpTotalMiles";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "mpPaceOffsetSecPerMile";
