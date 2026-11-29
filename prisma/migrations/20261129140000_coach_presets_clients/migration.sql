-- CreateTable
CREATE TABLE "coach_client_athletes" (
    "id" TEXT NOT NULL,
    "coachId" TEXT NOT NULL,
    "athleteId" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "coach_client_athletes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coach_presets" (
    "id" TEXT NOT NULL,
    "coachId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "objectiveOfPlan" TEXT,
    "workoutStructure" JSONB,
    "coachPlanOverview" JSONB,
    "longRunCycleWeeks" INTEGER,
    "minWeeklyMiles" INTEGER,
    "maxWeeklyMiles" INTEGER,
    "baseLongRunPoolMiles" DOUBLE PRECISION,
    "peakLongRunPoolMiles" DOUBLE PRECISION,
    "taperLongRunPoolMiles" DOUBLE PRECISION,
    "longRunConfigId" TEXT,
    "intervalsConfigId" TEXT,
    "tempoConfigId" TEXT,
    "easyConfigId" TEXT,
    "sourcePresetId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "coach_presets_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "workout_catalogue" ADD COLUMN "ownerCoachId" TEXT;

-- AlterTable
ALTER TABLE "training_plans" ADD COLUMN "coachPresetId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "coach_client_athletes_coachId_athleteId_key" ON "coach_client_athletes"("coachId", "athleteId");
CREATE INDEX "coach_client_athletes_coachId_idx" ON "coach_client_athletes"("coachId");
CREATE INDEX "coach_client_athletes_athleteId_idx" ON "coach_client_athletes"("athleteId");
CREATE INDEX "coach_presets_coachId_idx" ON "coach_presets"("coachId");
CREATE INDEX "workout_catalogue_ownerCoachId_idx" ON "workout_catalogue"("ownerCoachId");
CREATE INDEX "training_plans_coachPresetId_idx" ON "training_plans"("coachPresetId");

-- AddForeignKey
ALTER TABLE "coach_client_athletes" ADD CONSTRAINT "coach_client_athletes_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "coaches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "coach_client_athletes" ADD CONSTRAINT "coach_client_athletes_athleteId_fkey" FOREIGN KEY ("athleteId") REFERENCES "Athlete"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "coach_presets" ADD CONSTRAINT "coach_presets_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "coaches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "coach_presets" ADD CONSTRAINT "coach_presets_longRunConfigId_fkey" FOREIGN KEY ("longRunConfigId") REFERENCES "long_run_config"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "coach_presets" ADD CONSTRAINT "coach_presets_intervalsConfigId_fkey" FOREIGN KEY ("intervalsConfigId") REFERENCES "intervals_config"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "coach_presets" ADD CONSTRAINT "coach_presets_tempoConfigId_fkey" FOREIGN KEY ("tempoConfigId") REFERENCES "tempo_config"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "coach_presets" ADD CONSTRAINT "coach_presets_easyConfigId_fkey" FOREIGN KEY ("easyConfigId") REFERENCES "easy_config"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "workout_catalogue" ADD CONSTRAINT "workout_catalogue_ownerCoachId_fkey" FOREIGN KEY ("ownerCoachId") REFERENCES "coaches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "training_plans" ADD CONSTRAINT "training_plans_coachPresetId_fkey" FOREIGN KEY ("coachPresetId") REFERENCES "coach_presets"("id") ON DELETE SET NULL ON UPDATE CASCADE;