-- Durable phase identity for plan CSV. Existing rows get a kebab slug from name.

ALTER TABLE "phase_preset" ADD COLUMN "slug" TEXT;

DO $$
DECLARE
  rec RECORD;
  base TEXT;
  candidate TEXT;
  n INT;
BEGIN
  FOR rec IN
    SELECT id, name FROM "phase_preset" ORDER BY "createdAt", id
  LOOP
    base := trim(both '-' from regexp_replace(lower(coalesce(rec.name, '')), '[^a-z0-9]+', '-', 'g'));
    IF base IS NULL OR base = '' THEN
      base := 'phase';
    END IF;
    candidate := left(base, 80);
    n := 2;
    WHILE EXISTS (SELECT 1 FROM "phase_preset" WHERE slug = candidate) LOOP
      candidate := left(base, 70) || '-' || n;
      n := n + 1;
    END LOOP;
    UPDATE "phase_preset" SET slug = candidate WHERE id = rec.id;
  END LOOP;
END $$;

ALTER TABLE "phase_preset" ALTER COLUMN "slug" SET NOT NULL;

CREATE UNIQUE INDEX "phase_preset_slug_key" ON "phase_preset"("slug");
