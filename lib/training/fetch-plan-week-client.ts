/**
 * Browser fetch helpers for plan detail + week schedule (from `planSchedule` JSON on `training_plans`, not workouts-first).
 */

import { athleteBearerFetchHeaders } from "@/lib/athlete-bearer-fetch-headers";
import type { MyRacePointJson } from "@/lib/races/load-my-race";
import type { WeekPerformanceSnapshot } from "@/lib/training/week-performance-types";

export type { WeekPerformanceSnapshot };

export type PlanDayCard = {
  plannedWorkoutId: string | null;
  workoutId: string | null;
  workoutCompleted: boolean;
  dateKey: string;
  date: string;
  title: string;
  workoutType: string;
  phase: string;
  dayAssigned?: string | null;
  estimatedDistanceInMeters: number;
  garminDetailActivityId: string | null;
  skippedAt: string | null;
  skipReason: string | null;
  actualDistanceMeters: number | null;
  actualAvgPaceSecPerMile: number | null;
  actualAverageHeartRate: number | null;
  actualDurationSeconds: number | null;
  description?: string | null;
  trainingIntent?: string | null;
  prescriptionNarrative?: string | null;
};

export type GoalRacePaceResolved = {
  goalFinishTime: string | null;
  goalPaceSecPerMile: number | null;
  goalPaceDisplay: string | null;
  raceDistanceMiles: number | null;
  source: string | null;
};

export type RaceReadinessSummary = {
  projectedFinish: string | null;
  projectedPace: string | null;
  k: number | null;
  gapLabel: string | null;
  onTrack: boolean | null;
  confidence: string | null;
  longRunCapabilityMiles: number | null;
};

export async function fetchTrainingPlanDetail(
  planId: string,
  bearerToken: string
): Promise<{
  plan: unknown;
  athleteFiveKPace: string | null;
  weeklyMileageTargetPreference: number | null;
  goalRacePaceResolved: GoalRacePaceResolved | null;
  raceReadiness: RaceReadinessSummary | null;
  myRace: MyRacePointJson | null;
}> {
  const res = await fetch(`/api/training-plan/${planId}`, {
    headers: athleteBearerFetchHeaders(bearerToken),
  });
  const data = (await res.json()) as {
    error?: string;
    plan?: unknown;
    athleteFiveKPace?: string | null;
    weeklyMileageTargetPreference?: number | null;
    goalRacePaceResolved?: GoalRacePaceResolved | null;
    raceReadiness?: RaceReadinessSummary | null;
    myRace?: MyRacePointJson | null;
  };
  if (!res.ok) {
    throw new Error(typeof data.error === "string" ? data.error : "Failed to load plan");
  }
  const pref = data.weeklyMileageTargetPreference;
  return {
    plan: data.plan,
    athleteFiveKPace: data.athleteFiveKPace ?? null,
    weeklyMileageTargetPreference:
      typeof pref === "number" && Number.isFinite(pref) ? Math.round(pref) : null,
    goalRacePaceResolved: data.goalRacePaceResolved ?? null,
    raceReadiness: data.raceReadiness ?? null,
    myRace: data.myRace ?? null,
  };
}

/**
 * Week preview: `planSchedule` (structured `days[]` or legacy `schedule` string) + optional materialized workout ids.
 */
export async function fetchPlanWeekSchedule(
  planId: string,
  weekNumber: number,
  bearerToken: string
): Promise<{ days: PlanDayCard[]; weekPerformance: WeekPerformanceSnapshot | null }> {
  const res = await fetch(
    `/api/training/plan/week?planId=${encodeURIComponent(planId)}&weekNumber=${weekNumber}`,
    { headers: athleteBearerFetchHeaders(bearerToken) }
  );
  const data = (await res.json()) as {
    error?: string;
    days?: PlanDayCard[];
    weekPerformance?: WeekPerformanceSnapshot | null;
  };
  if (!res.ok) {
    throw new Error(typeof data.error === "string" ? data.error : "Failed to load week");
  }
  return {
    days: Array.isArray(data.days) ? data.days : [],
    weekPerformance: data.weekPerformance ?? null,
  };
}

/**
 * Resolve `planned_workouts.id` for a calendar day (creates prescribe row + segments if needed).
 */
export async function resolveWorkoutForPlanDay(
  planId: string,
  dateKeyOrIso: string,
  bearerToken: string
): Promise<string> {
  const res = await fetch(
    `/api/training/workout/day?planId=${encodeURIComponent(planId)}&date=${encodeURIComponent(dateKeyOrIso)}`,
    { headers: athleteBearerFetchHeaders(bearerToken) }
  );
  const data = (await res.json()) as {
    error?: string;
    plannedWorkoutId?: string;
    workoutId?: string;
  };
  const id = data.plannedWorkoutId ?? data.workoutId;
  if (!res.ok || typeof id !== "string") {
    throw new Error(
      typeof data.error === "string" ? data.error : "Could not open workout"
    );
  }
  return id;
}

/** Full workout + segments (lazy segment creation may run on server for I/T). */
export async function fetchTrainingWorkoutDetail(
  workoutId: string,
  bearerToken: string
): Promise<{ workout: unknown }> {
  const res = await fetch(`/api/training/workout/${encodeURIComponent(workoutId)}`, {
    headers: athleteBearerFetchHeaders(bearerToken),
  });
  const data = (await res.json()) as { error?: string; workout?: unknown };
  if (!res.ok || data.workout == null) {
    throw new Error(typeof data.error === "string" ? data.error : "Failed to load workout");
  }
  return { workout: data.workout };
}
