export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { requireAthleteFromBearer } from "@/lib/training/require-athlete";
import type { WorkoutType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  athleteCatalogueBrowseSelect,
  athleteLibraryWhere,
  parseAthleteCatalogueWorkoutType,
  upsertAthleteCatalogueWorkout,
} from "@/lib/training/athlete-catalogue-create";

/**
 * GET /api/workouts/athlete-catalogue
 * List athlete-owned library rows only (My workouts).
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAthleteFromBearer(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(request.url);
    const wtRaw = searchParams.get("workoutType")?.trim();
    const q = searchParams.get("q")?.trim();

    const items = await prisma.workout_catalogue.findMany({
      where: {
        ...athleteLibraryWhere(auth.athlete.id),
        ...(wtRaw && wtRaw.length > 0 ? { workoutType: wtRaw as WorkoutType } : {}),
        ...(q
          ? {
              OR: [
                { title: { contains: q, mode: "insensitive" } },
                { description: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: [{ updatedAt: "desc" }, { title: "asc" }],
      select: athleteCatalogueBrowseSelect,
    });

    return NextResponse.json({
      items: items.map((row) => ({ ...row, name: row.title })),
    });
  } catch (e: unknown) {
    console.error("GET /api/workouts/athlete-catalogue", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

/**
 * POST /api/workouts/athlete-catalogue
 * Athlete-authored catalogue row (private to owner; not staff catalogue).
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireAthleteFromBearer(request);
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
    const workoutType = parseAthleteCatalogueWorkoutType(body.workoutType);
    if (!workoutType) {
      return NextResponse.json(
        { error: "workoutType must be Easy, Tempo, Intervals, LongRun, or Race" },
        { status: 400 }
      );
    }

    const parsedFields =
      body.parsedFields != null &&
      typeof body.parsedFields === "object" &&
      !Array.isArray(body.parsedFields)
        ? (body.parsedFields as Record<string, unknown>)
        : body.parsedFields === undefined && typeof body === "object"
          ? extractParsedFieldsFromBody(body)
          : undefined;

    const item = await upsertAthleteCatalogueWorkout({
      athleteId: auth.athlete.id,
      name,
      description,
      workoutType,
      parsedFields,
    });

    return NextResponse.json({ item });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Could not create workout";
    const status = msg.includes("already have") ? 409 : 400;
    console.error("POST /api/workouts/athlete-catalogue", e);
    return NextResponse.json({ error: msg }, { status });
  }
}

/** Allow flat parsed field payloads (from ai-parse) without nested parsedFields key. */
function extractParsedFieldsFromBody(body: Record<string, unknown>): Record<string, unknown> | undefined {
  const structureKeys = [
    "warmupMiles",
    "cooldownMiles",
    "workBaseMiles",
    "workBaseReps",
    "workBaseRepMeters",
    "segmentPaceDist",
    "workPaceOffsetSecPerMile",
    "workBasePaceOffsetSecPerMile",
  ];
  const hasStructure = structureKeys.some((k) => Object.prototype.hasOwnProperty.call(body, k));
  if (!hasStructure) return undefined;

  const copy = { ...body };
  delete copy.name;
  delete copy.description;
  delete copy.workoutType;
  delete copy.parsedFields;
  return copy;
}
