-- Strava OAuth connection metadata (tokens already on Athlete from baseline).
ALTER TABLE "Athlete"
  ADD COLUMN IF NOT EXISTS "strava_scope" TEXT,
  ADD COLUMN IF NOT EXISTS "strava_connected_at" TIMESTAMP(3);