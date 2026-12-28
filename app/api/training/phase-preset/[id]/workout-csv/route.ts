export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";
import {
  applyPhaseWorkoutCsv,
  exportPhaseWorkoutCsv,
} from "@/lib/training/phase-preset-workout-csv";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  const authError = await assertStaffBearerAuth(request);
  if (authError) return authError;
  const { id } = await params;
  const csv = await exportPhaseWorkoutCsv(id);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="phase-${id}-workouts.csv"`,
    },
  });
}

export async function POST(request: NextRequest, { params }: Params) {
  const authError = await assertStaffBearerAuth(request);
  if (authError) return authError;
  const { id } = await params;
  const text = await request.text();
  const result = await applyPhaseWorkoutCsv(id, text);
  if (!result.ok) {
    return NextResponse.json({ success: false, errors: result.errors }, { status: 400 });
  }
  return NextResponse.json({ success: true, count: result.count });
}