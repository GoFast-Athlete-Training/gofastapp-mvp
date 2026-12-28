import type { WorkoutType } from "@prisma/client";
import { estimateMilesFromWorkoutBody } from "@/lib/training/catalogue-body-miles";

export type CatalogueMileEstimateInput = {
  workoutType?: WorkoutType | string | null;
  workoutBody?: unknown;
};

const FALLBACK_INTERVAL_MI = 5;
const FALLBACK_TEMPO_MI = 6;
const FALLBACK_EASY_MI = 5;

export function estimateCatalogueWorkoutMiles(
  row: CatalogueMileEstimateInput | null | undefined,
  workoutTypeFallback: Extract<WorkoutType, "Easy" | "Intervals" | "Tempo">,
  fallbackMiles?: number
): number {
  const fallback =
    fallbackMiles != null && Number.isFinite(fallbackMiles) && fallbackMiles > 0
      ? Math.round(fallbackMiles * 10) / 10
      : workoutTypeFallback === "Tempo"
        ? FALLBACK_TEMPO_MI
        : workoutTypeFallback === "Easy"
          ? FALLBACK_EASY_MI
          : FALLBACK_INTERVAL_MI;
  if (!row) return fallback;
  const fromBody = estimateMilesFromWorkoutBody(row.workoutBody);
  if (fromBody != null) {
    const minimum = workoutTypeFallback === "Easy" ? 1 : 3;
    return Math.max(minimum, fromBody);
  }
  return fallback;
}

export function catalogueWarmupWorkCooldownMiles(
  row: CatalogueMileEstimateInput | null | undefined,
): number | null {
  if (!row) return null;
  return estimateMilesFromWorkoutBody(row.workoutBody);
}
