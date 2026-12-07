-- Race-aware planned_workouts (plan schedule stamps on prescribe row)
CREATE TYPE "PlanRaceEventRole" AS ENUM ('PRIMARY', 'SECONDARY');

ALTER TABLE "planned_workouts"
  ADD COLUMN "athleteRaceId" TEXT,
  ADD COLUMN "raceRegistryId" TEXT,
  ADD COLUMN "planRaceEventRole" "PlanRaceEventRole",
  ADD COLUMN "raceName" TEXT,
  ADD COLUMN "legacyRacePlanId" TEXT;

ALTER TABLE "planned_workouts"
  ADD CONSTRAINT "planned_workouts_athleteRaceId_fkey"
    FOREIGN KEY ("athleteRaceId") REFERENCES "athlete_races"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "planned_workouts"
  ADD CONSTRAINT "planned_workouts_raceRegistryId_fkey"
    FOREIGN KEY ("raceRegistryId") REFERENCES "race_registry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "planned_workouts"
  ADD CONSTRAINT "planned_workouts_legacyRacePlanId_fkey"
    FOREIGN KEY ("legacyRacePlanId") REFERENCES "race_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "planned_workouts_athleteRaceId_idx" ON "planned_workouts"("athleteRaceId");
CREATE INDEX "planned_workouts_planId_athleteRaceId_idx" ON "planned_workouts"("planId", "athleteRaceId");