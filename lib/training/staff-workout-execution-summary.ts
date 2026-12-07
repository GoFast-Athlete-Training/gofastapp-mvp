/**
 * Compact execution payload for staff coach view (read-only).
 */

import type {
  WorkoutExecutionVerdict,
  WorkoutPerformanceAnalysis,
} from "./workout-performance-analysis";
import type { WorkoutWithAnalysis } from "./load-workout-analysis";

const METERS_PER_MILE = 1609.34;

export type StaffWorkoutExecutionSummary = {
  workoutId: string;
  plannedWorkoutId: string | null;
  title: string;
  workoutType: string;
  planDay: string | null;
  plannedMiles: number | null;
  actualMiles: number | null;
  actualAvgPaceSecPerMile: number | null;
  paceDeltaSecPerMile: number | null;
  garminDetailActivityId: string | null;
  activityName: string | null;
  executionHeadline: string | null;
  executionVerdict: WorkoutExecutionVerdict | null;
  performanceAnalysis: WorkoutPerformanceAnalysis;
};

function milesFromMeters(m: number | null | undefined): number | null {
  if (m == null || !Number.isFinite(m) || m <= 0) return null;
  return Math.round((m / METERS_PER_MILE) * 10) / 10;
}

export function toStaffWorkoutExecutionSummary(
  workout: WorkoutWithAnalysis,
  analysis: WorkoutPerformanceAnalysis,
  planDay: string | null,
): StaffWorkoutExecutionSummary {
  return {
    workoutId: workout.id,
    plannedWorkoutId: workout.plannedWorkoutId ?? null,
    title: workout.title,
    workoutType: String(workout.workoutType),
    planDay,
    plannedMiles: milesFromMeters(workout.estimatedDistanceInMeters),
    actualMiles: milesFromMeters(workout.actualDistanceMeters),
    actualAvgPaceSecPerMile: workout.actualAvgPaceSecPerMile,
    paceDeltaSecPerMile: workout.paceDeltaSecPerMile,
    garminDetailActivityId: workout.garminDetailActivityId,
    activityName: workout.garmin_detail_activity?.activityName ?? null,
    executionHeadline: analysis.executionHeadline,
    executionVerdict: analysis.executionVerdict,
    performanceAnalysis: analysis,
  };
}