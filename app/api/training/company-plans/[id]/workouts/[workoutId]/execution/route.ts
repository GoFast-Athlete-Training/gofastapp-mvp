export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";
import { getStaffPlanWorkoutByWorkoutId } from "@/lib/training/staff-plan-workout-get";

type Params = { params: Promise<{ id: string; workoutId: string }> };

/** @deprecated Prefer GET .../workouts/[workoutId] — same payload under `workout` */
export async function GET(request: NextRequest, { params }: Params) {
  const authErr = await assertStaffBearerAuth(request);
  if (authErr) return authErr;

  const { id: planId, workoutId } = await params;
  const result = await getStaffPlanWorkoutByWorkoutId({ planId, workoutId });
  if (!result.ok) {
    return NextResponse.json({ success: false, error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    success: true,
    workout: result.workout,
    execution: result.workout,
  });
}