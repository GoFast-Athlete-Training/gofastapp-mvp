-- Catalogue trainingIntent: string[] → single optional string (why).
-- (USING must not contain subqueries — array_to_string only.)
ALTER TABLE "workout_catalogue"
ALTER COLUMN "trainingIntent" TYPE TEXT
USING (
  CASE
    WHEN "trainingIntent" IS NULL OR cardinality("trainingIntent") = 0 THEN NULL
    ELSE nullif(trim(array_to_string("trainingIntent", '. ')), '')
  END
);

-- Snap catalogue copy onto plan days and instances (what + why).
ALTER TABLE "planned_workouts" ADD COLUMN IF NOT EXISTS "description" TEXT;
ALTER TABLE "planned_workouts" ADD COLUMN IF NOT EXISTS "trainingIntent" TEXT;

ALTER TABLE "workouts" ADD COLUMN IF NOT EXISTS "trainingIntent" TEXT;