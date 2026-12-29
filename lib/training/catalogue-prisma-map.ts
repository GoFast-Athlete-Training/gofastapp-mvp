import { Prisma } from "@prisma/client";
import type { CatalogueRowInput } from "@/lib/training/catalogue-row";

export function catalogueRowToPrismaWrite(
  d: CatalogueRowInput,
  opts?: { includeSlug?: boolean }
): Prisma.workout_catalogueUncheckedCreateInput {
  const includeSlug = opts?.includeSlug !== false;
  return {
    title: d.title,
    runSubType: d.runSubType,
    ...(includeSlug && d.slug !== undefined ? { slug: d.slug } : {}),
    description: d.description,
    workoutType: d.workoutType,
    workoutBody:
      d.workoutBody == null ? Prisma.JsonNull : (d.workoutBody as Prisma.InputJsonValue),
    notes: d.notes,
    ...(d.trainingIntent !== undefined ? { trainingIntent: d.trainingIntent } : {}),
    ...(d.aerobicCoefficient !== undefined ? { aerobicCoefficient: d.aerobicCoefficient } : {}),
    ...(d.intensityCoefficient !== undefined ? { intensityCoefficient: d.intensityCoefficient } : {}),
    ...(d.intensitySustainCoefficient !== undefined
      ? { intensitySustainCoefficient: d.intensitySustainCoefficient }
      : {}),
    ...(d.aggregateIntensityCoefficient !== undefined
      ? { aggregateIntensityCoefficient: d.aggregateIntensityCoefficient }
      : {}),
    ...(d.estimatedMiles !== undefined ? { estimatedMiles: d.estimatedMiles } : {}),
  };
}
