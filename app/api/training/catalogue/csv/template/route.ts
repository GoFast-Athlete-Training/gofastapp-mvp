export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";
import { catalogueCsvTemplate } from "@/lib/training/catalogue-csv-import";

export async function GET(request: NextRequest) {
  const authErr = await assertStaffBearerAuth(request);
  if (authErr) return authErr;

  const csv = catalogueCsvTemplate();
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="workout-catalogue-template.csv"',
    },
  });
}