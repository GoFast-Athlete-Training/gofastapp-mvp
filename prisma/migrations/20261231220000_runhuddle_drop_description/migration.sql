-- Stakeholder copy lives on concept; drop redundant description.
UPDATE "runhuddle_activations"
SET "concept" = COALESCE(NULLIF(TRIM("concept"), ''), "description", "name")
WHERE "concept" IS NULL OR TRIM("concept") = '' OR "description" IS NOT NULL;

UPDATE "runhuddle_activations"
SET "concept" = "name"
WHERE "concept" IS NULL OR TRIM("concept") = '';

ALTER TABLE "runhuddle_activations" ALTER COLUMN "concept" SET NOT NULL;

ALTER TABLE "runhuddle_activations" DROP COLUMN "description";