-- Catalogue identity is title. Pace and HR live on workoutBody steps.
-- Segment intensity is stored so Garmin does not sniff titles.

ALTER TABLE "workout_catalogue" RENAME COLUMN "name" TO "title";

-- Copy leftover row HR and MP intent onto body steps while those columns still exist.
DO $$
DECLARE
  rec RECORD;
  body jsonb;
  items jsonb;
  new_items jsonb;
  item jsonb;
  legs jsonb;
  new_legs jsonb;
  leg jsonb;
  i int;
  j int;
  is_mp boolean;
  generic_title boolean;
BEGIN
  FOR rec IN
    SELECT id, title, "workoutBody", "paceAnchor",
           "intendedHeartRateZone", "intendedHRBpmLow", "intendedHRBpmHigh"
    FROM "workout_catalogue"
  LOOP
    body := rec."workoutBody";
    IF body IS NULL OR jsonb_typeof(body) <> 'object' THEN
      CONTINUE;
    END IF;
    items := body->'items';
    IF items IS NULL OR jsonb_typeof(items) <> 'array' THEN
      CONTINUE;
    END IF;

    is_mp := rec."paceAnchor" IN ('mpSimulation', 'goalRacePace');
    new_items := '[]'::jsonb;

    FOR i IN 0 .. jsonb_array_length(items) - 1 LOOP
      item := items->i;
      IF item->>'kind' = 'repeat' AND jsonb_typeof(item->'legs') = 'array' THEN
        legs := item->'legs';
        new_legs := '[]'::jsonb;
        FOR j IN 0 .. jsonb_array_length(legs) - 1 LOOP
          leg := legs->j;
          generic_title := COALESCE(leg->>'title', '') IN ('Work', 'Interval', '');
          IF generic_title THEN
            leg := jsonb_set(leg, '{title}', to_jsonb(rec.title));
          END IF;
          IF rec."intendedHeartRateZone" IS NOT NULL AND (leg->>'intendedHeartRateZone') IS NULL THEN
            leg := jsonb_set(leg, '{intendedHeartRateZone}', to_jsonb(rec."intendedHeartRateZone"));
          END IF;
          IF rec."intendedHRBpmLow" IS NOT NULL AND (leg->'intendedHRBpmLow') IS NULL THEN
            leg := jsonb_set(leg, '{intendedHRBpmLow}', to_jsonb(rec."intendedHRBpmLow"));
          END IF;
          IF rec."intendedHRBpmHigh" IS NOT NULL AND (leg->'intendedHRBpmHigh') IS NULL THEN
            leg := jsonb_set(leg, '{intendedHRBpmHigh}', to_jsonb(rec."intendedHRBpmHigh"));
          END IF;
          IF is_mp AND COALESCE(leg->>'intensity', '') IN ('ACTIVE', 'INTERVAL', '')
             AND (leg->>'paceKey') IS NULL THEN
            leg := jsonb_set(leg, '{paceKey}', '"marathonPace"'::jsonb);
          END IF;
          IF (leg->>'paceKey') = 'mp' THEN
            leg := jsonb_set(leg, '{paceKey}', '"marathonPace"'::jsonb);
          END IF;
          new_legs := new_legs || jsonb_build_array(leg);
        END LOOP;
        item := jsonb_set(item, '{legs}', new_legs);
      ELSE
        generic_title := COALESCE(item->>'title', '') IN ('Work', 'Interval', '');
        IF generic_title THEN
          item := jsonb_set(item, '{title}', to_jsonb(rec.title));
        END IF;
        IF rec."intendedHeartRateZone" IS NOT NULL AND (item->>'intendedHeartRateZone') IS NULL THEN
          item := jsonb_set(item, '{intendedHeartRateZone}', to_jsonb(rec."intendedHeartRateZone"));
        END IF;
        IF rec."intendedHRBpmLow" IS NOT NULL AND (item->'intendedHRBpmLow') IS NULL THEN
          item := jsonb_set(item, '{intendedHRBpmLow}', to_jsonb(rec."intendedHRBpmLow"));
        END IF;
        IF rec."intendedHRBpmHigh" IS NOT NULL AND (item->'intendedHRBpmHigh') IS NULL THEN
          item := jsonb_set(item, '{intendedHRBpmHigh}', to_jsonb(rec."intendedHRBpmHigh"));
        END IF;
        IF is_mp AND COALESCE(item->>'intensity', '') IN ('ACTIVE', 'INTERVAL', '')
           AND (item->>'paceKey') IS NULL THEN
          item := jsonb_set(item, '{paceKey}', '"marathonPace"'::jsonb);
        END IF;
        IF (item->>'paceKey') = 'mp' THEN
          item := jsonb_set(item, '{paceKey}', '"marathonPace"'::jsonb);
        END IF;
      END IF;
      new_items := new_items || jsonb_build_array(item);
    END LOOP;

    UPDATE "workout_catalogue"
    SET "workoutBody" = jsonb_set(body, '{items}', new_items)
    WHERE id = rec.id;
  END LOOP;
END $$;

ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "paceAnchor";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "intendedHeartRateZone";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "intendedHRBpmLow";
ALTER TABLE "workout_catalogue" DROP COLUMN IF EXISTS "intendedHRBpmHigh";

ALTER TABLE "planned_workout_segments" ADD COLUMN IF NOT EXISTS "intensity" TEXT;
ALTER TABLE "workout_segments" ADD COLUMN IF NOT EXISTS "intensity" TEXT;
