-- Scheduling truth is runDay + local clock fields + canonical IANA timezone context.
-- Ambiguous legacy rows must be corrected explicitly; this migration never derives
-- a civil day from date/startsAt or supplies a timezone default.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "city_runs" WHERE "runDay" IS NULL) THEN
    RAISE EXCEPTION
      'city_runs civil schedule migration blocked: rows with null runDay require explicit audit';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "city_runs"
    WHERE "raceRegistryId" IS NULL
      AND NULLIF(BTRIM("timezone"), '') IS NULL
  ) THEN
    RAISE EXCEPTION
      'city_runs civil schedule migration blocked: standalone/club rows require explicit IANA timezone';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "city_runs" cr
    JOIN "race_registry" rr ON rr."id" = cr."raceRegistryId"
    WHERE cr."raceRegistryId" IS NOT NULL
      AND NULLIF(BTRIM(rr."timezone"), '') IS NULL
  ) THEN
    RAISE EXCEPTION
      'city_runs civil schedule migration blocked: race-linked rows require canonical parent timezone';
  END IF;
END $$;

UPDATE "city_runs"
SET "timezone" = NULL
WHERE "raceRegistryId" IS NOT NULL;

DROP INDEX IF EXISTS "city_runs_date_idx";

ALTER TABLE "city_runs" ALTER COLUMN "runDay" SET NOT NULL;

ALTER TABLE "city_runs" DROP COLUMN IF EXISTS "date";
ALTER TABLE "city_runs" DROP COLUMN IF EXISTS "startsAt";

-- Index already created in 20261023160000_city_runs_run_day; safe when re-applying after a partial deploy.

ALTER TABLE "race_registry"
  ALTER COLUMN "timezone" DROP DEFAULT;
