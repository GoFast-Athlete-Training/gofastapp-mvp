export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireCoachFromBearer } from "@/lib/training/assert-coach-bearer-auth";
import { serializeCoachPresetForApi } from "@/lib/training/coach-preset-blueprint";

type RouteParams = { params: Promise<{ id: string }> };

async function loadOwnedPreset(coachId: string, id: string) {
  return prisma.coach_presets.findFirst({
    where: { id, coachId },
  });
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const auth = await requireCoachFromBearer(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { id } = await params;
    const row = await loadOwnedPreset(auth.coach.id, id);
    if (!row) {
      return NextResponse.json({ error: "Coach preset not found" }, { status: 404 });
    }
    return NextResponse.json({ coachPreset: serializeCoachPresetForApi(row) });
  } catch (e: unknown) {
    console.error("GET /api/coach-presets/[id]", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to load coach preset" },
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const auth = await requireCoachFromBearer(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { id } = await params;
    const existing = await loadOwnedPreset(auth.coach.id, id);
    if (!existing) {
      return NextResponse.json({ error: "Coach preset not found" }, { status: 404 });
    }

    const body = (await request.json()) as Record<string, unknown>;
    const data: {
      title?: string;
      description?: string | null;
      objectiveOfPlan?: string | null;
      updatedAt: Date;
    } = { updatedAt: new Date() };

    if (typeof body.title === "string" && body.title.trim()) {
      data.title = body.title.trim();
    }
    if ("description" in body) {
      data.description =
        body.description === null
          ? null
          : typeof body.description === "string"
            ? body.description.trim() || null
            : existing.description;
    }
    if ("objectiveOfPlan" in body) {
      data.objectiveOfPlan =
        body.objectiveOfPlan === null
          ? null
          : typeof body.objectiveOfPlan === "string"
            ? body.objectiveOfPlan.trim() || null
            : existing.objectiveOfPlan;
    }

    const row = await prisma.coach_presets.update({
      where: { id },
      data,
    });

    return NextResponse.json({ coachPreset: serializeCoachPresetForApi(row) });
  } catch (e: unknown) {
    console.error("PATCH /api/coach-presets/[id]", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to update coach preset" },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const auth = await requireCoachFromBearer(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { id } = await params;
    const existing = await loadOwnedPreset(auth.coach.id, id);
    if (!existing) {
      return NextResponse.json({ error: "Coach preset not found" }, { status: 404 });
    }

    await prisma.coach_presets.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e: unknown) {
    console.error("DELETE /api/coach-presets/[id]", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to delete coach preset" },
      { status: 500 },
    );
  }
}