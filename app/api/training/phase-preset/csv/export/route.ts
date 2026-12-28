export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { phaseCatalogRowsToCsv } from "@/lib/training/phase-preset-catalog-csv";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";

export async function GET(request: NextRequest) {
  const authErr = await assertStaffBearerAuth(request);
  if (authErr) return authErr;

  const rows = await prisma.phase_preset.findMany({
    orderBy: [{ name: "asc" }, { slug: "asc" }],
    select: { slug: true, name: true, description: true },
  });
  const csv = phaseCatalogRowsToCsv(rows);
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="phase-presets.csv"',
    },
  });
}
