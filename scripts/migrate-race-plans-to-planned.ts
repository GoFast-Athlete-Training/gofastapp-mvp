/**
 * One-time / ops: copy race_plans.planJson blocks → Race planned_workout_segments.
 *
 * Usage: npx tsx scripts/migrate-race-plans-to-planned.ts [--dry-run]
 */

import { prisma } from "../lib/prisma";
import { normalizeRacePlanDocument } from "../lib/races/race-plan-builder";
import { racePlanDocumentToWorkoutSteps } from "../lib/races/race-plan-document-to-segments";
import { persistRacePlanDocumentToPlannedWorkout } from "../lib/training/persist-race-plan-to-planned";

const dryRun = process.argv.includes("--dry-run");

async function main() {
  const rows = await prisma.race_plans.findMany({
    where: { planId: { not: null } },
    select: {
      id: true,
      athleteId: true,
      athleteRaceId: true,
      planId: true,
      title: true,
      planJson: true,
      garminWorkoutId: true,
    },
  });

  let migrated = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const row of rows) {
    const planId = row.planId?.trim();
    if (!planId) {
      skipped++;
      continue;
    }
    const doc = normalizeRacePlanDocument(row.planJson);
    const steps = racePlanDocumentToWorkoutSteps(doc);
    if (steps.length === 0) {
      skipped++;
      continue;
    }

    if (dryRun) {
      console.log("[dry-run] would migrate", row.id, row.athleteRaceId, planId);
      migrated++;
      continue;
    }

    try {
      const { plannedWorkoutId } = await persistRacePlanDocumentToPlannedWorkout({
        athleteId: row.athleteId,
        athleteRaceId: row.athleteRaceId,
        planId,
        title: row.title,
        planJson: doc,
      });

      if (row.garminWorkoutId != null) {
        await prisma.planned_workouts.update({
          where: { id: plannedWorkoutId },
          data: {
            garminWorkoutId: row.garminWorkoutId,
            legacyRacePlanId: row.id,
            updatedAt: new Date(),
          },
        });
      } else {
        await prisma.planned_workouts.update({
          where: { id: plannedWorkoutId },
          data: { legacyRacePlanId: row.id, updatedAt: new Date() },
        });
      }

      migrated++;
    } catch (e) {
      errors.push(`${row.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  console.log(JSON.stringify({ migrated, skipped, errors }, null, 2));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => void prisma.$disconnect());