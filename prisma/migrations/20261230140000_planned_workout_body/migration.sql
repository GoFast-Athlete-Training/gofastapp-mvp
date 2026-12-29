-- AlterTable
ALTER TABLE "planned_workouts" ADD COLUMN "workoutBody" JSONB;

-- AlterTable
ALTER TABLE "workouts" ADD COLUMN "workoutBody" JSONB;