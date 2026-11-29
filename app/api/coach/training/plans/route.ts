export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { TrainingPlanLifecycle } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  assertCoachClientAthlete,
  requireCoachFromBearer,
} from "@/lib/training/assert-coach-bearer-auth";

/** GET /api/coach/training/plans?athleteId= — gated client plan list. */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireCoachFromBearer(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const athleteId = request.nextUrl.searchParams.get("athleteId")?.trim() ?? "";
    if (!athleteId) {
      return NextResponse.json({ error: "athleteId query is required" }, { status: 400 });
    }

    const allowed = await assertCoachClientAthlete(auth.coach.id, athleteId);
    if (!allowed) {
      return NextResponse.json({ error: "Athlete is not on your client roster" }, { status: 403 });
    }

    const plans = await prisma.training_plans.findMany({
      where: { athleteId },
      orderBy: [{ lifecycleStatus: "asc" }, { updatedAt: "desc" }],
      select: {
        id: true,
        name: true,
        athleteId: true,
        totalWeeks: true,
        startDay: true,
        lifecycleStatus: true,
        coachReviewStatus: true,
        coachPresetId: true,
        athletePresetId: true,
        presetId: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({ plans });
  } catch (e: unknown) {
    console.error("GET /api/coach/training/plans", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to load plans" },
      { status: 500 },
    );
  }
}

function planId(): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 15);
  return `c${timestamp}${random}`;
}

/** POST — coach assigns stub plan to client (Phase A). */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireCoachFromBearer(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = (await request.json()) as Record<string, unknown>;
    const athleteId = typeof body.athleteId === "string" ? body.athleteId.trim() : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const coachPresetId =
      typeof body.coachPresetId === "string" ? body.coachPresetId.trim() : "";

    if (!athleteId || !name) {
      return NextResponse.json({ error: "athleteId and name are required" }, { status: 400 });
    }

    const allowed = await assertCoachClientAthlete(auth.coach.id, athleteId);
    if (!allowed) {
      return NextResponse.json({ error: "Athlete is not on your client roster" }, { status: 403 });
    }

    if (coachPresetId) {
      const preset = await prisma.coach_presets.findFirst({
        where: { id: coachPresetId, coachId: auth.coach.id },
        select: { id: true },
      });
      if (!preset) {
        return NextResponse.json({ error: "coachPresetId not found" }, { status: 404 });
      }
    }

    const totalWeeks =
      typeof body.totalWeeks === "number" && body.totalWeeks > 0
        ? Math.min(body.totalWeeks, 52)
        : 8;
    const startDay =
      typeof body.startDay === "string" && body.startDay.trim()
        ? body.startDay.trim()
        : new Date().toISOString().slice(0, 10);
    const startDate = new Date(`${startDay}T12:00:00.000Z`);

    await prisma.training_plans.updateMany({
      where: { athleteId, lifecycleStatus: TrainingPlanLifecycle.ACTIVE },
      data: { lifecycleStatus: TrainingPlanLifecycle.ARCHIVED },
    });

    const notes = typeof body.notes === "string" ? body.notes.trim() : "";

    const plan = await prisma.training_plans.create({
      data: {
        id: planId(),
        athleteId,
        name,
        startDate,
        startDay,
        totalWeeks,
        lifecycleStatus: TrainingPlanLifecycle.ACTIVE,
        coachReviewStatus: "DRAFT",
        coachPresetId: coachPresetId || null,
        planSchedule: notes
          ? [{ weekNumber: 1, days: [{ day: "Mon", note: notes }] }]
          : undefined,
        updatedAt: new Date(),
      },
      select: {
        id: true,
        name: true,
        athleteId: true,
        totalWeeks: true,
        startDay: true,
        coachPresetId: true,
      },
    });

    return NextResponse.json({ plan }, { status: 201 });
  } catch (e: unknown) {
    console.error("POST /api/coach/training/plans", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to create plan" },
      { status: 500 },
    );
  }
}