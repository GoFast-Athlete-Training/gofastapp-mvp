import { Prisma } from "@prisma/client";
import type { CatalogueRowInput } from "@/lib/training/catalogue-row";

export function catalogueRowToPrismaWrite(
  d: CatalogueRowInput,
  opts?: { includeSlug?: boolean }
): Prisma.workout_catalogueUncheckedCreateInput {
  const includeSlug = opts?.includeSlug !== false;
  return {
    name: d.name,
    runSubType: d.runSubType,
    ...(includeSlug && d.slug !== undefined ? { slug: d.slug } : {}),
    description: d.description,
    workoutType: d.workoutType,
    segmentPaceDist:
      d.segmentPaceDist === null
        ? Prisma.JsonNull
        : (d.segmentPaceDist as Prisma.InputJsonValue),
    warmupFraction: d.warmupFraction,
    workFraction: d.workFraction,
    cooldownFraction: d.cooldownFraction,
    paceAnchor: d.paceAnchor,
    mpFraction: d.mpFraction,
    mpBlockPosition: d.mpBlockPosition,
    mpBlockProgression: d.mpBlockProgression,
    workBaseReps: d.workBaseReps,
    workBaseRepMeters: d.workBaseRepMeters,
    recoveryDistanceMeters: d.recoveryDistanceMeters,
    recoveryDurationSeconds: d.recoveryDurationSeconds,
    warmupMiles: d.warmupMiles,
    warmupPaceOffsetSecPerMile: d.warmupPaceOffsetSecPerMile,
    cooldownMiles: d.cooldownMiles,
    cooldownPaceOffsetSecPerMile: d.cooldownPaceOffsetSecPerMile,
    workBaseMiles: d.workBaseMiles,
    workPaceOffsetSecPerMile: d.workPaceOffsetSecPerMile,
    workBasePaceOffsetSecPerMile: d.workBasePaceOffsetSecPerMile,
    recoveryPaceOffsetSecPerMile: d.recoveryPaceOffsetSecPerMile,
    mpTotalMiles: d.mpTotalMiles,
    mpPaceOffsetSecPerMile: d.mpPaceOffsetSecPerMile,
    intendedHeartRateZone: d.intendedHeartRateZone,
    intendedHRBpmLow: d.intendedHRBpmLow,
    intendedHRBpmHigh: d.intendedHRBpmHigh,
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
  };
}