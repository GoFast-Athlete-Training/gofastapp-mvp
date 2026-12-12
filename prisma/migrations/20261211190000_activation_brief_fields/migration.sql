ALTER TABLE "activation_opportunities" ADD COLUMN IF NOT EXISTS "tagline" TEXT;
ALTER TABLE "activation_opportunities" ADD COLUMN IF NOT EXISTS "positioning" TEXT;
ALTER TABLE "activation_opportunities" ADD COLUMN IF NOT EXISTS "participantExperience" TEXT;
ALTER TABLE "activation_opportunities" ADD COLUMN IF NOT EXISTS "targetAudience" TEXT;
ALTER TABLE "activation_opportunities" ADD COLUMN IF NOT EXISTS "estimatedParticipants" INTEGER;
ALTER TABLE "activation_opportunities" ADD COLUMN IF NOT EXISTS "brandOpportunity" TEXT;
ALTER TABLE "activation_opportunities" ADD COLUMN IF NOT EXISTS "participationAsk" TEXT;