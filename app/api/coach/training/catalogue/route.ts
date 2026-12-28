export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireCoachFromBearer } from "@/lib/training/assert-coach-bearer-auth";
import {
  coachCatalogueBrowseSelect,
  coachLibraryWhere,
} from "@/lib/training/coach-catalogue-create";
import { publishedCatalogueWhere } from "@/lib/gofast-publishing";
/** GET /api/coach/training/catalogue — staff shared + coach-owned. */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireCoachFromBearer(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const [staff, mine] = await Promise.all([
      prisma.workout_catalogue.findMany({
        where: publishedCatalogueWhere(),
        orderBy: { title: "asc" },
        select: coachCatalogueBrowseSelect,
      }),
      prisma.workout_catalogue.findMany({
        where: coachLibraryWhere(auth.coach.id),
        orderBy: { updatedAt: "desc" },
        select: coachCatalogueBrowseSelect,
      }),
    ]);

    return NextResponse.json({
      staff: staff.map((row) => ({ ...row, name: row.title })),
      mine: mine.map((row) => ({ ...row, name: row.title })),
    });
  } catch (e: unknown) {
    console.error("GET /api/coach/training/catalogue", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to load catalogue" },
      { status: 500 },
    );
  }
}