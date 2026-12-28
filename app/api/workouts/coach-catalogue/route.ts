export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireCoachFromBearer } from "@/lib/training/assert-coach-bearer-auth";
import {
  coachCatalogueBrowseSelect,
  coachLibraryWhere,
  createCoachCatalogueWorkout,
} from "@/lib/training/coach-catalogue-create";
import { publishedCatalogueWhere } from "@/lib/gofast-publishing";

/** GET — coach-owned catalogue plus read-only shared staff rows. */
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
    console.error("GET /api/workouts/coach-catalogue", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to load catalogue" },
      { status: 500 },
    );
  }
}

/** POST — coach-authored Tempo/Intervals row. */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireCoachFromBearer(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = (await request.json()) as Record<string, unknown>;
    const name = typeof body.name === "string" ? body.name : "";
    const description =
      body.description === null || body.description === undefined
        ? null
        : typeof body.description === "string"
          ? body.description
          : null;
    const wtRaw = typeof body.workoutType === "string" ? body.workoutType.trim() : "";
    if (wtRaw !== "Tempo" && wtRaw !== "Intervals") {
      return NextResponse.json({ error: "workoutType must be Tempo or Intervals" }, { status: 400 });
    }

    const parsedFields =
      body.parsedFields != null &&
      typeof body.parsedFields === "object" &&
      !Array.isArray(body.parsedFields)
        ? (body.parsedFields as Record<string, unknown>)
        : undefined;

    const item = await createCoachCatalogueWorkout({
      coachId: auth.coach.id,
      name,
      description,
      workoutType: wtRaw,
      parsedFields,
    });

    return NextResponse.json({ item });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Could not create workout";
    const status = msg.includes("already have") ? 409 : 400;
    console.error("POST /api/workouts/coach-catalogue", e);
    return NextResponse.json({ error: msg }, { status });
  }
}