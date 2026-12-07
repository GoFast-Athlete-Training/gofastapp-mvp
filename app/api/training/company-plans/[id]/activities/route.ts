export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";

/** Deprecated — coach review uses plan workout stamps (workouts.id) via GET .../week and GET .../workouts/[workoutId]. */
export async function GET(request: NextRequest) {
  const authErr = await assertStaffBearerAuth(request);
  if (authErr) return authErr;

  return NextResponse.json(
    {
      success: false,
      error:
        "Removed. Use GET /api/training/company-plans/{planId}/week and GET .../workouts/{workoutId} for stamped plan workouts.",
    },
    { status: 410 },
  );
}