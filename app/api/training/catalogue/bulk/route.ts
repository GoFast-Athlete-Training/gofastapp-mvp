export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";

/** @deprecated Retired — use CSV export/create/patch routes. */
export async function POST(request: NextRequest) {
  const authErr = await assertStaffBearerAuth(request);
  if (authErr) return authErr;

  return NextResponse.json(
    {
      success: false,
      error:
        "Bulk upsert is retired. Use /api/training/catalogue/csv/export, /csv/create, and /csv/patch.",
    },
    { status: 410 }
  );
}