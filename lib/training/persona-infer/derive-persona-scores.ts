import { parsePaceToSecondsPerMile } from "@/lib/workout-generator/pace-calculator";
import {
  assemblePersonaScores,
  goalAggressivenessScoreFromSignals,
  speedScoreFromFiveKSecPerMile,
  trainingExperienceScoreFromSignals,
  volumeScoreFromWeeklyMiles,
} from "@/lib/training/persona-infer/band-algorithm";
import type { PersonaInferScores } from "@/lib/training/persona-infer/types";

export type DerivePersonaScoresInput = {
  weeklyMileage: number | null | undefined;
  longRunCapabilityMiles: number | null | undefined;
  avgWeeklyMilesSnapshot: number | null | undefined;
  fiveKPace: string | null | undefined;
  yearsRunning: number | null | undefined;
  marathonsCompleted: number | null | undefined;
  halfMarathonsCompleted: number | null | undefined;
  ultrasCompleted: number | null | undefined;
  trainingHistoryUtterance?: string | null;
  weeklyMileageTarget?: number | null | undefined;
  goalRaceTime?: string | null;
  goalRacePaceDisplay?: string | null;
  goalDistanceMiles?: number | null;
  racingForFun?: boolean;
};

function goalSecPerMileFromPlan(input: DerivePersonaScoresInput): number | null {
  const display = input.goalRacePaceDisplay?.trim();
  if (display) {
    try {
      return parsePaceToSecondsPerMile(display);
    } catch {
      /* fall through */
    }
  }
  const gt = input.goalRaceTime?.trim();
  const miles = input.goalDistanceMiles;
  if (!gt || miles == null || miles <= 0) return null;
  const parts = gt.split(":").map((p) => Number(p));
  if (parts.some((p) => !Number.isFinite(p))) return null;
  let totalSec = 0;
  if (parts.length === 3) {
    totalSec = parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
  } else if (parts.length === 2) {
    totalSec = parts[0]! * 60 + parts[1]!;
  } else return null;
  return totalSec / miles;
}

export function derivePersonaScores(input: DerivePersonaScoresInput): PersonaInferScores {
  const weekly =
    input.weeklyMileage ??
    (input.avgWeeklyMilesSnapshot != null && Number.isFinite(input.avgWeeklyMilesSnapshot)
      ? Math.round(input.avgWeeklyMilesSnapshot)
      : null);

  const currentVolume = volumeScoreFromWeeklyMiles(weekly, input.longRunCapabilityMiles);

  let fiveKSec: number | null = null;
  const fp = input.fiveKPace?.trim();
  if (fp) {
    try {
      fiveKSec = parsePaceToSecondsPerMile(fp);
    } catch {
      fiveKSec = null;
    }
  }
  const currentSpeed = speedScoreFromFiveKSecPerMile(fiveKSec);

  const trainingExperience = trainingExperienceScoreFromSignals({
    yearsRunning: input.yearsRunning,
    marathonsCompleted: input.marathonsCompleted,
    halfMarathonsCompleted: input.halfMarathonsCompleted,
    ultrasCompleted: input.ultrasCompleted,
    trainingHistoryUtterance: input.trainingHistoryUtterance,
  });

  const currentGoalAggressiveness = goalAggressivenessScoreFromSignals({
    currentVolume,
    weeklyMileageTarget: input.weeklyMileageTarget,
    currentWeeklyMiles: weekly,
    racingForFun: input.racingForFun,
    goalSecPerMile: goalSecPerMileFromPlan(input),
    currentFiveKSecPerMile: fiveKSec,
  });

  return assemblePersonaScores({
    trainingExperience,
    currentVolume,
    currentSpeed,
    currentGoalAggressiveness,
  });
}