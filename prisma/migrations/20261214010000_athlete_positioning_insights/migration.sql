-- Non-destructive: positioning insights columns (group 3)

ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "brandPositioning" TEXT;
ALTER TABLE "Athlete" ADD COLUMN IF NOT EXISTS "expressedValues" TEXT;