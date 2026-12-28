-- Universal catalogue body + phase imprint (junction + rotation JSON).

ALTER TABLE "workout_catalogue" ADD COLUMN IF NOT EXISTS "workoutBody" JSONB;

ALTER TABLE "phase_preset" ADD COLUMN IF NOT EXISTS "easyRotation" JSONB;
ALTER TABLE "phase_preset" ADD COLUMN IF NOT EXISTS "tempoRotation" JSONB;
ALTER TABLE "phase_preset" ADD COLUMN IF NOT EXISTS "intervalsRotation" JSONB;
ALTER TABLE "phase_preset" ADD COLUMN IF NOT EXISTS "longRunRotation" JSONB;

CREATE TABLE IF NOT EXISTS "phase_preset_workout" (
    "id" TEXT NOT NULL,
    "phasePresetId" TEXT NOT NULL,
    "runType" "WorkoutType" NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "catalogueWorkoutId" TEXT NOT NULL,

    CONSTRAINT "phase_preset_workout_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "phase_preset_workout_phasePresetId_runType_sortOrder_key"
ON "phase_preset_workout"("phasePresetId", "runType", "sortOrder");

CREATE INDEX IF NOT EXISTS "phase_preset_workout_phasePresetId_idx"
ON "phase_preset_workout"("phasePresetId");

CREATE INDEX IF NOT EXISTS "phase_preset_workout_catalogueWorkoutId_idx"
ON "phase_preset_workout"("catalogueWorkoutId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'phase_preset_workout_phasePresetId_fkey'
  ) THEN
    ALTER TABLE "phase_preset_workout"
    ADD CONSTRAINT "phase_preset_workout_phasePresetId_fkey"
    FOREIGN KEY ("phasePresetId") REFERENCES "phase_preset"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'phase_preset_workout_catalogueWorkoutId_fkey'
  ) THEN
    ALTER TABLE "phase_preset_workout"
    ADD CONSTRAINT "phase_preset_workout_catalogueWorkoutId_fkey"
    FOREIGN KEY ("catalogueWorkoutId") REFERENCES "workout_catalogue"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;