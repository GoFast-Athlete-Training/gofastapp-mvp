/**
 * Staff read of a plan-scoped workout instance by workouts.id (stamp), with performance analysis.
 */

import { prisma } from "@/lib/prisma";
import { loadWorkoutForAnalysis } from "@/lib/training/load-workout-analysis";
import {
  toStaffWorkoutExecutionSummary,
  type StaffWorkoutExecutionSummary,
} from "@/lib/training/staff-workout-execution-summary";

export type StaffPlanWorkoutGetResult =
  | { ok: true; workout: StaffWorkoutExecutionSummary }
  | { ok: false; status: number; error: string };

export async function getStaffPlanWorkoutByWorkoutId(params: {
  planId: string;
  workoutId: string;
}): Promise<StaffPlanWorkoutGetResult> {
  const { planId, workoutId } = params;

  const plan = await prisma.training_plans.findUnique({
    where: { id: planId },
    select: { athleteId: true },
  });
  if (!plan) {
    return { ok: false, status: 404, error: "Not found" };
  }

  const workoutRow = await prisma.workouts.findFirst({
    where: { id: workoutId, athleteId: plan.athleteId },
    select: { id: true, planId: true, plannedWorkoutId: true },
  });
  if (!workoutRow) {
    return { ok: false, status: 404, error: "Workout not found" };
  }
  if (workoutRow.planId != null && workoutRow.planId !== planId) {
    return { ok: false, status: 403, error: "Workout not on this plan" };
  }
  if (workoutRow.planId == null && workoutRow.plannedWorkoutId) {
    const pw = await prisma.planned_workouts.findUnique({
      where: { id: workoutRow.plannedWorkoutId },
      select: { planId: true },
    });
    if (pw?.planId !== planId) {
      return { ok: false, status: 403, error: "Workout not on this plan" };
    }
  }

  const loaded = await loadWorkoutForAnalysis({
    workoutId,
    athleteId: plan.athleteId,
  });
  if (!loaded) {
    return { ok: false, status: 404, error: "Workout not found" };
  }

  let planDay: string | null = null;
  if (loaded.workout.plannedWorkoutId) {
    const pw = await prisma.planned_workouts.findUnique({
      where: { id: loaded.workout.plannedWorkoutId },
      select: { planDay: true, planId: true },
    });
    if (pw?.planId === planId) planDay = pw.planDay;
  }

  const workout = toStaffWorkoutExecutionSummary(
    loaded.workout,
    loaded.performanceAnalysis,
    planDay,
  );

  return { ok: true, workout };
}