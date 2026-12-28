import type { Prisma, WorkoutType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { publishedCatalogueWhere } from "@/lib/gofast-publishing";

/** Published staff/global catalogue row — plan CSV and materializer SOT. */
export function staffCatalogueWhere(name: string, workoutType: WorkoutType) {
  return publishedCatalogueWhere({
    name,
    workoutType,
  }) satisfies Prisma.workout_catalogueWhereInput;
}

export async function findStaffCatalogueByNameAndType(
  name: string,
  workoutType: WorkoutType,
  client: Pick<typeof prisma, "workout_catalogue"> = prisma
) {
  return client.workout_catalogue.findFirst({
    where: staffCatalogueWhere(name, workoutType),
  });
}