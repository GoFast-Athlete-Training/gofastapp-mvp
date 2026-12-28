import type { PrismaClient } from "@prisma/client";
import { newEntityId } from "@/lib/training/new-entity-id";
import { allocateUniqueCatalogueSlug } from "@/lib/training/allocate-unique-catalogue-slug";
import { SEED_CATALOGUE_ROWS } from "@/lib/training/catalogue-seed-rows";
import { findStaffCatalogueByNameAndType } from "@/lib/training/staff-catalogue-lookup";
import { legacyCatalogueToWorkoutBody } from "@/lib/training/catalogue-legacy-to-workout-body";

export async function runCatalogueSeed(prisma: PrismaClient): Promise<{
  created: number;
  updated: number;
}> {
  const now = new Date();
  let created = 0;
  let updated = 0;

  for (const row of SEED_CATALOGUE_ROWS) {
    const existing = await findStaffCatalogueByNameAndType(row.name, row.workoutType, prisma);

    const data = {
      runSubType: row.runSubType ?? null,
      description: row.description,
      workoutBody: legacyCatalogueToWorkoutBody(row) as object,
      notes: row.notes,
      updatedAt: now,
    };

    if (existing) {
      await prisma.workout_catalogue.update({
        where: { id: existing.id },
        data,
      });
      updated++;
    } else {
      const slug = await allocateUniqueCatalogueSlug(row.name, prisma);
      await prisma.workout_catalogue.create({
        data: {
          id: newEntityId(),
          title: row.name,
          workoutType: row.workoutType,
          slug,
          ...data,
        },
      });
      created++;
    }
  }

  return { created, updated };
}
