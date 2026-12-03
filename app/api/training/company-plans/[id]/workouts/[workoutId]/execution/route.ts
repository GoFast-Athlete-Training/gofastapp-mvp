export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";
import { loadWorkoutForAnalysis } from "@/lib/training/load-workout-analysis";
import { toStaffWorkoutExecutionSummary } from "@/lib/training/staff-workout-execution-summary";

type Params = { params: Promise<{ id: string; workoutId: string }> };

/**
 * GET staff read-only workout execution analysis for coach athlete view.
 */
export async function GET(request: NextRequest, { params }: Params) {
  const authErr = await assertStaffBearerAuth(request);
  if (authErr) return authErr;

  const { id: planId, workoutId } = await params;

  const plan = await prisma.training_plans.findUnique({
    where: { id: planId },
    select: { athleteId: true },
  });
  if (!plan) {
    return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  }

  const workoutRow = await prisma.workouts.findFirst({
    where: { id: workoutId, athleteId: plan.athleteId },
    select: { id: true, planId: true, plannedWorkoutId: true },
  });
  if (!workoutRow) {
    return NextResponse.json({ success: false, error: "Workout not found" }, { status: 404 });
  }
  if (workoutRow.planId != null && workoutRow.planId !== planId) {
    return NextResponse.json({ success: false, error: "Workout not on this plan" }, { status: 403 });
  }
  if (workoutRow.planId == null && workoutRow.plannedWorkoutId) {
    const pw = await prisma.planned_workouts.findUnique({
      where: { id: workoutRow.plannedWorkoutId },
      select: { planId: true },
    });
    if (pw?.planId !== planId) {
      return NextResponse.json({ success: false, error: "Workout not on this plan" }, { status: 403 });
    }
  }

  const loaded = await loadWorkoutForAnalysis({
    workoutId,
    athleteId: plan.athleteId,
  });
  if (!loaded) {
    return NextResponse.json({ success: false, error: "Workout not found" }, { status: 404 });
  }

  let planDay: string | null = null;
  if (loaded.workout.plannedWorkoutId) {
    const pw = await prisma.planned_workouts.findUnique({
      where: { id: loaded.workout.plannedWorkoutId },
      select: { planDay: true, planId: true },
    });
    if (pw?.planId === planId) planDay = pw.planDay;
  }

  const summary = toStaffWorkoutExecutionSummary(
    loaded.workout,
    loaded.performanceAnalysis,
    planDay,
  );

  return NextResponse.json({ success: true, execution: summary });
}