/**
 * Rewrite workout_catalogue.workoutBody from legacy { version, items } to { workBlocks }.
 *
 *   npx tsx scripts/migrate-catalogue-workout-body-workblocks.ts        # dry-run
 *   npx tsx scripts/migrate-catalogue-workout-body-workblocks.ts --apply
 */

import { prisma } from "../lib/prisma";
import { parseWorkoutBody } from "../lib/training/workout-body-parse";

const apply = process.argv.includes("--apply");

async function main() {
  const rows = await prisma.workout_catalogue.findMany({
    select: { id: true, title: true, workoutBody: true },
  });
  let touched = 0;
  for (const row of rows) {
    const raw = row.workoutBody;
    if (raw == null || typeof raw !== "object") continue;
    const rec = raw as Record<string, unknown>;
    if (Array.isArray(rec.workBlocks)) continue;
    const normalized = parseWorkoutBody(raw);
    if (!normalized) continue;
    touched += 1;
    console.log(
      `${apply ? "UPDATE" : "DRY-RUN"} ${row.id} ${row.title}: legacy → ${normalized.workBlocks.length} work block(s)`
    );
    if (apply) {
      await prisma.workout_catalogue.update({
        where: { id: row.id },
        data: { workoutBody: normalized as object },
      });
    }
  }
  console.log(`${apply ? "Updated" : "Would update"} ${touched} row(s).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());