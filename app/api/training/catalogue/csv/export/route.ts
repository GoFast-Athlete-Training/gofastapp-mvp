export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";
import { publishedCatalogueWhere } from "@/lib/gofast-publishing";
import { catalogueRowsToCsv } from "@/lib/training/catalogue-csv";

export async function GET(request: NextRequest) {
  const authErr = await assertStaffBearerAuth(request);
  if (authErr) return authErr;

  try {
    const workoutType = request.nextUrl.searchParams.get("workoutType")?.trim();
    const rows = await prisma.workout_catalogue.findMany({
      where: publishedCatalogueWhere(
        workoutType
          ? { workoutType: workoutType as import("@prisma/client").WorkoutType }
          : {}
      ),
      orderBy: [{ workoutType: "asc" }, { title: "asc" }],
    });
    const csv = catalogueRowsToCsv(rows);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="workout-catalogue-published.csv"',
      },
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Server error";
    console.error("GET /api/training/catalogue/csv/export", e);
    return NextResponse.json(
      { success: false, error: "Server error", details: msg },
      { status: 500 }
    );
  }
}