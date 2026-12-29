-- Persona infer scores (Athlete), plan slug snap, catalog bucket coords

ALTER TABLE "Athlete"
  ADD COLUMN "trainingExperienceScore" INTEGER,
  ADD COLUMN "currentVolumeScore" INTEGER,
  ADD COLUMN "currentSpeedScore" INTEGER,
  ADD COLUMN "currentGoalAggressivenessScore" INTEGER,
  ADD COLUMN "personaSlug" TEXT;

ALTER TABLE "training_plans"
  ADD COLUMN "personaSlug" TEXT;

ALTER TABLE "training_plan_persona"
  ADD COLUMN "trainingExperienceScore" INTEGER,
  ADD COLUMN "currentVolumeScore" INTEGER,
  ADD COLUMN "currentSpeedScore" INTEGER,
  ADD COLUMN "currentGoalAggressivenessScore" INTEGER;