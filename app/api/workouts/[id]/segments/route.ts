export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAthleteFromBearer } from "@/lib/training/require-athlete";
import { Prisma } from "@prisma/client";
import {
  replacePrescribeSegmentsForAthlete,
  replacePrescribeWorkoutBodyForAthlete,
  resolveWorkoutTargetForAthlete,
  type PrescribeSegmentInput,
} from "@/lib/training/workout-or-planned-resolve";
import { parseWorkoutBody } from "@/lib/training/workout-body-parse";
import {
  canonicalizeSegmentsForPersist,
  workoutStepsToPrescribeInput,
  type SegmentCanonicalizeInput,
} from "@/lib/training/segment-canonicalize";

type Ctx = { params: Promise<{ id: string }> };

function normalizeRecoveryFields(o: Record<string, unknown>): {
  recoveryDurationType: string | null;
  recoveryDurationValue: number | null;
} {
  const raw = o.recoveryDurationType;
  if (raw === undefined || raw === null || raw === "") {
    return { recoveryDurationType: null, recoveryDurationValue: null };
  }
  const t = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (t === "NONE") {
    return { recoveryDurationType: "NONE", recoveryDurationValue: null };
  }
  if (t !== "DISTANCE" && t !== "TIME") {
    return { recoveryDurationType: null, recoveryDurationValue: null };
  }
  const vRaw = o.recoveryDurationValue;
  const v =
    typeof vRaw === "number" && Number.isFinite(vRaw)
      ? vRaw
      : vRaw != null && vRaw !== ""
        ? Number(vRaw)
        : NaN;
  if (!Number.isFinite(v) || v <= 0) {
    return { recoveryDurationType: null, recoveryDurationValue: null };
  }
  return { recoveryDurationType: t, recoveryDurationValue: v };
}

function normalizeSegments(raw: unknown): PrescribeSegmentInput[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out: PrescribeSegmentInput[] = [];
  for (let i = 0; i < raw.length; i++) {
    const seg = raw[i];
    if (!seg || typeof seg !== "object") return null;
    const o = seg as Record<string, unknown>;
    const title = typeof o.title === "string" ? o.title.trim() : "";
    if (!title) return null;
    const durationValue =
      typeof o.durationValue === "number" ? o.durationValue : Number(o.durationValue);
    if (!Number.isFinite(durationValue)) return null;
    const durationType = o.durationType === "TIME" ? "TIME" : "DISTANCE";
    const stepOrder =
      typeof o.stepOrder === "number" && Number.isFinite(o.stepOrder)
        ? o.stepOrder
        : i + 1;
    let repeatCount: number | null;
    if (o.repeatCount == null || o.repeatCount === "") {
      repeatCount = null;
    } else {
      const r = typeof o.repeatCount === "number" ? o.repeatCount : Number(o.repeatCount);
      repeatCount = Number.isFinite(r) && r > 0 ? Math.floor(r) : null;
    }
    const notes =
      o.notes == null
        ? null
        : typeof o.notes === "string"
          ? o.notes
          : null;
    const targets =
      o.targets === undefined || o.targets === null
        ? null
        : (o.targets as Prisma.InputJsonValue);
    const { recoveryDurationType, recoveryDurationValue } = normalizeRecoveryFields(o);
    out.push({
      stepOrder,
      title,
      durationType,
      durationValue,
      targets,
      repeatCount,
      notes,
      recoveryDurationType,
      recoveryDurationValue,
    });
  }
  return out;
}

function prescribeToCanonicalizeInput(
  segments: PrescribeSegmentInput[]
): SegmentCanonicalizeInput[] {
  return segments.map((s) => ({
    stepOrder: s.stepOrder,
    title: s.title,
    durationType: s.durationType,
    durationValue: s.durationValue,
    targets: (s.targets ?? undefined) as SegmentCanonicalizeInput["targets"],
    repeatCount: s.repeatCount ?? undefined,
    notes: s.notes,
    recoveryDurationType: s.recoveryDurationType,
    recoveryDurationValue: s.recoveryDurationValue,
  }));
}

async function loadSegmentsResponseWorkout(id: string, athleteId: string) {
  const target = await resolveWorkoutTargetForAthlete(id, athleteId);
  if (!target) return null;

  if (target.kind === "standalone") {
    return prisma.workouts.findFirst({
      where: { id: target.workoutId, athleteId },
      include: { segments: { orderBy: { stepOrder: "asc" } } },
    });
  }

  return prisma.planned_workouts.findFirst({
    where: { id: target.plannedWorkoutId, athleteId },
    include: { segments: { orderBy: { stepOrder: "asc" } } },
  });
}

/**
 * GET /api/workouts/[id]/segments
 * Prescribed segments for assign / clone flows.
 */
export async function GET(request: NextRequest, ctx: Ctx) {
  try {
    const auth = await requireAthleteFromBearer(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await ctx.params;
    const workout = await loadSegmentsResponseWorkout(id, auth.athlete.id);
    if (!workout) {
      return NextResponse.json({ error: "Workout not found" }, { status: 404 });
    }

    const segments = "segments" in workout && Array.isArray(workout.segments) ? workout.segments : [];
    const workoutBody =
      "workoutBody" in workout ? (workout as { workoutBody: unknown }).workoutBody : null;
    return NextResponse.json({
      workout: {
        id: workout.id,
        title: workout.title,
        workoutType: workout.workoutType,
        workoutBody,
        segments,
      },
    });
  } catch (error: unknown) {
    console.error("GET /api/workouts/[id]/segments", error);
    return NextResponse.json({ error: "Failed to load segments" }, { status: 500 });
  }
}

/**
 * PUT /api/workouts/[id]/segments
 * Atomically replace all segments (prescribed only; clears lap actuals on new rows).
 * Plan days write to planned_workout_segments (and synced instance when spawned).
 */
export async function PUT(request: NextRequest, ctx: Ctx) {
  try {
    const auth = await requireAthleteFromBearer(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id: workoutId } = await ctx.params;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    if (
      body &&
      typeof body === "object" &&
      "workoutBody" in body &&
      (body as { workoutBody: unknown }).workoutBody != null
    ) {
      const parsed = parseWorkoutBody((body as { workoutBody: unknown }).workoutBody);
      if (!parsed) {
        return NextResponse.json({ error: "Invalid workoutBody" }, { status: 400 });
      }
      const target = await replacePrescribeWorkoutBodyForAthlete({
        id: workoutId,
        athleteId: auth.athlete.id,
        body: parsed,
      });
      if (!target) {
        return NextResponse.json({ error: "Workout not found" }, { status: 404 });
      }
      return NextResponse.json({ success: true, workoutBody: parsed });
    }

    const segmentsPayload = Array.isArray(body)
      ? body
      : body &&
          typeof body === "object" &&
          "segments" in body &&
          Array.isArray((body as { segments: unknown }).segments)
        ? (body as { segments: unknown[] }).segments
        : null;

    const normalized = normalizeSegments(segmentsPayload);
    if (!normalized) {
      return NextResponse.json(
        { error: "Provide a non-empty segments array with title and durationValue per row" },
        { status: 400 }
      );
    }

    const segmentImport =
      body &&
      typeof body === "object" &&
      "segmentImport" in body &&
      typeof (body as { segmentImport?: unknown }).segmentImport === "string"
        ? (body as { segmentImport: string }).segmentImport
        : undefined;
    const verbatimImport = segmentImport === "csv" || segmentImport === "blocks";

    const canonical: PrescribeSegmentInput[] = workoutStepsToPrescribeInput(
      canonicalizeSegmentsForPersist(prescribeToCanonicalizeInput(normalized), {
        verbatim: verbatimImport,
      })
    ).map((s) => ({
      stepOrder: s.stepOrder,
      title: s.title,
      durationType: s.durationType,
      durationValue: s.durationValue,
      targets: (s.targets ?? null) as Prisma.InputJsonValue | null,
      repeatCount: s.repeatCount ?? null,
      notes: s.notes,
      recoveryDurationType: s.recoveryDurationType ?? null,
      recoveryDurationValue: s.recoveryDurationValue ?? null,
    }));

    const target = await replacePrescribeSegmentsForAthlete({
      id: workoutId,
      athleteId: auth.athlete.id,
      normalized: canonical,
    });

    if (!target) {
      return NextResponse.json({ error: "Workout not found" }, { status: 404 });
    }

    const updated = await loadSegmentsResponseWorkout(workoutId, auth.athlete.id);

    return NextResponse.json({ workout: updated });
  } catch (error: unknown) {
    console.error("PUT /api/workouts/[id]/segments", error);
    return NextResponse.json(
      { error: "Failed to replace segments" },
      { status: 500 }
    );
  }
}
