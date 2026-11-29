export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireCoachFromBearer } from "@/lib/training/assert-coach-bearer-auth";
import { serializeCoachPresetForApi } from "@/lib/training/coach-preset-blueprint";

/** GET /api/coach-presets — coach-owned presets (Phase A stub list). */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireCoachFromBearer(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const rows = await prisma.coach_presets.findMany({
      where: { coachId: auth.coach.id },
      orderBy: { updatedAt: "desc" },
    });

    return NextResponse.json({
      coachPresets: rows.map(serializeCoachPresetForApi),
    });
  } catch (e: unknown) {
    console.error("GET /api/coach-presets", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to load coach presets" },
      { status: 500 },
    );
  }
}

/** POST /api/coach-presets — Phase A: title + optional description only. */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireCoachFromBearer(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = (await request.json()) as Record<string, unknown>;
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title) {
      return NextResponse.json({ error: "title is required" }, { status: 400 });
    }

    const description =
      typeof body.description === "string" ? body.description.trim() || null : null;
    const objectiveOfPlan =
      typeof body.objectiveOfPlan === "string" ? body.objectiveOfPlan.trim() || null : null;

    const row = await prisma.coach_presets.create({
      data: {
        coachId: auth.coach.id,
        title,
        description,
        objectiveOfPlan,
        updatedAt: new Date(),
      },
    });

    return NextResponse.json({ coachPreset: serializeCoachPresetForApi(row) }, { status: 201 });
  } catch (e: unknown) {
    console.error("POST /api/coach-presets", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to create coach preset" },
      { status: 500 },
    );
  }
}