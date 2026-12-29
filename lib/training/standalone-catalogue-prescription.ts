/**
 * Catalogue prescription for standalone workouts — same anchors as plan materialization.
 */

import type { workout_catalogue } from "@prisma/client";
import { parsePaceToSecondsPerMile } from "@/lib/workout-generator/pace-calculator";
import type { WorkoutStep } from "./prescription";
import {
  prescribeFromWorkoutBody,
  resolveCatalogueWorkoutBody,
} from "./prescribe-workout-body";
import { stampWorkoutBodyForPrescription } from "./stamp-workout-body";
import { resolveGoalRacePace } from "./goal-pace-calculator";
import type { WorkoutBody } from "./workout-body-types";
import {
  workoutBodyRequiresFiveKPace,
  workoutBodyRequiresGoalRacePace,
} from "./workout-body-types";
import {
  parseAthletePaceAdjuster,
  type AthletePaceAdjusterRow,
} from "./athlete-pace-adjuster";

export type PrescriptionAthleteContext = {
  fiveKPace: string | null;
  goalRacePace: number | null;
} & AthletePaceAdjusterRow;

export type PrescriptionGoalContext = {
  goalTime: string | null;
  dbGoalRacePaceSecPerMile: number | null;
  goalDistance: string | null;
  distanceMeters: number | null;
  distanceLabel: string | null;
};

export type PrescriptionAnchors =
  | {
      anchorSecPerMile: number;
      goalRacePaceSecPerMile: number | null;
    }
  | { needsFiveKPace: true };

export function resolvePrescriptionAnchors(
  athlete: PrescriptionAthleteContext,
  goal: PrescriptionGoalContext | null,
  body?: WorkoutBody | null
): PrescriptionAnchors {
  const needsFiveK = body ? workoutBodyRequiresFiveKPace(body) : true;
  const needsGoalStamp = body ? workoutBodyRequiresGoalRacePace(body) : false;
  const fiveK = athlete.fiveKPace?.trim();
  let anchorSecPerMile = 0;
  if (needsFiveK) {
    if (!fiveK) {
      return { needsFiveKPace: true };
    }
    try {
      anchorSecPerMile = parsePaceToSecondsPerMile(fiveK);
    } catch {
      return { needsFiveKPace: true };
    }
  } else if (fiveK) {
    try {
      anchorSecPerMile = parsePaceToSecondsPerMile(fiveK);
    } catch {
      anchorSecPerMile = 0;
    }
  }

  const goalRacePaceSecPerMile = goal
    ? resolveGoalRacePace({
        goalTime: goal.goalTime,
        dbGoalRacePaceSecPerMile: goal.dbGoalRacePaceSecPerMile,
        athleteSnapGoalRacePace: athlete.goalRacePace,
        distanceMeters: goal.distanceMeters,
        distanceLabel: goal.distanceLabel,
        goalDistance: goal.goalDistance,
      }).goalPaceSecPerMile
    : null;

  if (
    needsGoalStamp &&
    (goalRacePaceSecPerMile == null || !Number.isFinite(goalRacePaceSecPerMile))
  ) {
    throw new Error(
      "Plan goal race pace is missing; set a goal time on your race for goal-race-pace segments."
    );
  }

  return { anchorSecPerMile, goalRacePaceSecPerMile };
}

export function prescribeCatalogueEntry(params: {
  entry: Pick<workout_catalogue, "id" | "workoutType" | "workoutBody">;
  scheduleMiles: number;
  athlete: PrescriptionAthleteContext;
  goal: PrescriptionGoalContext | null;
  planCycleIndex?: number | null;
  presetPaceNudgeSecPerMile?: number | null;
}): {
  steps: WorkoutStep[];
  goalRacePaceSecPerMile: number | null;
  workoutBody: WorkoutBody;
} {
  const body = resolveCatalogueWorkoutBody(params.entry);
  if (!body) {
    throw new Error(
      `Catalogue workout ${params.entry.id} has no workoutBody declaration.`
    );
  }

  const anchors = resolvePrescriptionAnchors(params.athlete, params.goal, body);
  if ("needsFiveKPace" in anchors) {
    throw new Error("Athlete.fiveKPace is missing; set 5K pace on your profile.");
  }

  const paceAdjuster = parseAthletePaceAdjuster(params.athlete);
  const workoutBody = stampWorkoutBodyForPrescription({
    body,
    workoutType: params.entry.workoutType,
    scheduleMiles: params.scheduleMiles,
    anchorSecondsPerMile: anchors.anchorSecPerMile,
    racePaceSecondsPerMile: anchors.goalRacePaceSecPerMile,
    paceAdjuster,
    presetPaceNudgeSecPerMile: params.presetPaceNudgeSecPerMile ?? 0,
  });
  const steps = prescribeFromWorkoutBody({
    entry: params.entry,
    body,
    scheduleMiles: params.scheduleMiles,
    anchorSecondsPerMile: anchors.anchorSecPerMile,
    racePaceSecondsPerMile: anchors.goalRacePaceSecPerMile,
    paceAdjuster,
    presetPaceNudgeSecPerMile: params.presetPaceNudgeSecPerMile ?? 0,
  });

  return {
    steps,
    goalRacePaceSecPerMile: anchors.goalRacePaceSecPerMile,
    workoutBody,
  };
}

export function goalContextFromPrimaryGoal(
  primary: {
    goalTime?: string | null;
    goalRacePace?: number | null;
    distance?: string | null;
    athlete_race?: {
      distanceMeters?: number | null;
      distanceLabel?: string | null;
      goalDistance?: string | null;
      goalTime?: string | null;
      goalRacePace?: number | null;
    } | null;
  } | null
): PrescriptionGoalContext | null {
  if (!primary) return null;
  const ar = primary.athlete_race;
  return {
    goalTime: ar?.goalTime?.trim() || primary.goalTime?.trim() || null,
    dbGoalRacePaceSecPerMile: ar?.goalRacePace ?? primary.goalRacePace ?? null,
    goalDistance: ar?.goalDistance?.trim() || primary.distance?.trim() || null,
    distanceMeters: ar?.distanceMeters ?? null,
    distanceLabel: ar?.distanceLabel ?? null,
  };
}

export function athleteContextFromRow(athlete: {
  fiveKPace?: string | null;
  goalRacePace?: number | null;
  paceAdjusterEasySecPerMile?: number | null;
  paceAdjusterLongRunSecPerMile?: number | null;
  paceAdjusterThresholdSecPerMile?: number | null;
  paceAdjusterIntervalSecPerMile?: number | null;
}): PrescriptionAthleteContext {
  return {
    fiveKPace: athlete.fiveKPace ?? null,
    goalRacePace: athlete.goalRacePace ?? null,
    paceAdjusterEasySecPerMile: athlete.paceAdjusterEasySecPerMile,
    paceAdjusterLongRunSecPerMile: athlete.paceAdjusterLongRunSecPerMile,
    paceAdjusterThresholdSecPerMile: athlete.paceAdjusterThresholdSecPerMile,
    paceAdjusterIntervalSecPerMile: athlete.paceAdjusterIntervalSecPerMile,
  };
}
