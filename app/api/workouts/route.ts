import { NextRequest, NextResponse } from "next/server";
import { Prisma, WorkoutType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAthleteFromBearer } from "@/lib/training/require-athlete";
import { parseOptionalWorkoutDate } from "@/lib/training/workout-date-parse";
import { ymdFromDate } from "@/lib/training/plan-utils";
import { segmentSnapshotDocumentFromDbRows } from "@/lib/training/workout-segment-snapshot";
import { canonicalizeSegmentsForPersist } from "@/lib/training/segment-canonicalize";
import { parseWorkoutBody } from "@/lib/training/workout-body-parse";
import { ensureWorkoutSegmentsFromBody } from "@/lib/training/sync-segments-from-body";

export const dynamic = "force-dynamic";

/** YYYY-MM-DD → [start, end) in UTC for that calendar day */
function utcDayRangeFromYmd(dateStr: string): { gte: Date; lt: Date } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1970 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return {
    gte: new Date(Date.UTC(y, mo - 1, d, 0, 0, 0)),
    lt: new Date(Date.UTC(y, mo - 1, d + 1, 0, 0, 0)),
  };
}

/** Map client sport chip → workoutType filter */
function sportWorkoutTypeFilter(
  sport: string | null
): Pick<Prisma.workoutsWhereInput, "workoutType"> | Record<string, never> {
  if (!sport || sport === "all") return {};
  const runTypes: WorkoutType[] = [
    WorkoutType.Easy,
    WorkoutType.LongRun,
    WorkoutType.Intervals,
    WorkoutType.Tempo,
    WorkoutType.Race,
  ];
  if (sport === "run") return { workoutType: { in: runTypes } };
  if (sport === "bike" || sport === "cycle" || sport === "swim") {
    // workouts.workoutType is run-only; bike/swim live on separate tables.
    return { workoutType: { in: [] } };
  }
  return {
    workoutType: {
      notIn: runTypes,
    },
  };
}

function completedStampsWhere() {
  return {
    OR: [
      { actualDistanceMeters: { gt: 0 } },
      { actualDurationSeconds: { gt: 0 } },
    ],
  };
}

/**
 * GET /api/workouts
 * List workouts for the authenticated athlete.
 * Optional: `?limit=20&offset=0` for pagination (max limit 100). When omitted, returns all (legacy).
 * Optional: `?standalone=1` — only workouts with no training plan (`planId` null).
 * Optional: `?plan=1` — only workouts tied to a training plan (`planId` not null).
 * Optional: `?date=YYYY-MM-DD` — only workouts whose scheduled `date` falls on that calendar day (UTC).
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAthleteFromBearer(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { athlete } = auth;

    const { searchParams } = new URL(request.url);
    const limitRaw = searchParams.get("limit");
    const offsetRaw = searchParams.get("offset");
    const usePaging =
      limitRaw != null ||
      offsetRaw != null ||
      searchParams.get("paged") === "1";

    let take: number | undefined;
    let skip = 0;
    if (usePaging) {
      const limit = Math.min(
        Math.max(parseInt(limitRaw ?? "20", 10) || 20, 1),
        100
      );
      take = limit;
      skip = Math.max(parseInt(offsetRaw ?? "0", 10) || 0, 0);
    }

    const standaloneOnly = searchParams.get("standalone") === "1";
    const planOnly = searchParams.get("plan") === "1";
    const workoutTypeParam = searchParams.get("workoutType")?.trim() ?? "";
    const titleQuery = searchParams.get("q")?.trim() ?? "";
    const matchedOnly = searchParams.get("matched") === "1";
    const completedOnly =
      searchParams.get("completed") === "1" || matchedOnly;
    const sportParam = searchParams.get("sport")?.trim().toLowerCase() ?? null;
    const dateParam = searchParams.get("date");
    const dateRange =
      dateParam && dateParam.trim() ? utcDayRangeFromYmd(dateParam) : null;

    const workoutTypeFilter =
      workoutTypeParam && Object.values(WorkoutType).includes(workoutTypeParam as WorkoutType)
        ? { workoutType: workoutTypeParam as WorkoutType }
        : {};

    const where = {
      athleteId: athlete.id,
      ...(standaloneOnly ? { planId: null } : {}),
      ...(planOnly ? { planId: { not: null } } : {}),
      ...(completedOnly ? completedStampsWhere() : {}),
      ...(dateRange ? { date: { gte: dateRange.gte, lt: dateRange.lt } } : {}),
      ...sportWorkoutTypeFilter(sportParam),
      ...workoutTypeFilter,
      ...(titleQuery
        ? { title: { contains: titleQuery, mode: "insensitive" as const } }
        : {}),
    };

    const listSelect = {
      id: true,
      title: true,
      workoutType: true,
      description: true,
      date: true,
      plannedWorkoutId: true,
      planId: true,
      estimatedDistanceInMeters: true,
      actualDistanceMeters: true,
      actualAvgPaceSecPerMile: true,
      actualDurationSeconds: true,
      actualAverageHeartRate: true,
      garminDetailActivityId: true,
      publicTitle: true,
      weekNumber: true,
      _count: { select: { segments: true } },
    } as const;

    const [workouts, total] = await Promise.all([
      usePaging
        ? prisma.workouts.findMany({
            where,
            select: listSelect,
            orderBy: [{ date: "desc" }, { createdAt: "desc" }],
            take: take!,
            skip,
          })
        : prisma.workouts.findMany({
            where,
            include: {
              segments: {
                orderBy: { stepOrder: "asc" },
              },
            },
            orderBy: [{ date: "desc" }, { createdAt: "desc" }],
          }),
      usePaging
        ? prisma.workouts.count({ where })
        : Promise.resolve(0),
    ]);

    if (usePaging) {
      return NextResponse.json({
        workouts,
        total,
        offset: skip,
        hasMore: skip + workouts.length < total,
      });
    }

    return NextResponse.json({ workouts });
  } catch (error: any) {
    console.error("Error fetching workouts:", error);
    return NextResponse.json(
      { error: "Failed to fetch workouts" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/workouts
 * Body: `{ "ids": string[] }` — delete many workouts owned by the athlete.
 */
export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireAthleteFromBearer(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { athlete } = auth;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    const ids =
      body &&
      typeof body === "object" &&
      "ids" in body &&
      Array.isArray((body as { ids: unknown }).ids)
        ? (body as { ids: unknown[] }).ids.filter(
            (id): id is string => typeof id === "string" && id.length > 0
          )
        : [];

    if (ids.length === 0) {
      return NextResponse.json(
        { error: "Provide a non-empty ids array" },
        { status: 400 }
      );
    }

    const result = await prisma.workouts.deleteMany({
      where: { athleteId: athlete.id, id: { in: ids } },
    });

    return NextResponse.json({ deleted: result.count });
  } catch (error: unknown) {
    console.error("DELETE /api/workouts", error);
    return NextResponse.json(
      { error: "Failed to delete workouts" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/workouts
 * Create a new workout
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireAthleteFromBearer(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { athlete } = auth;

    const body = await request.json();
    const {
      title,
      description,
      workoutType = "Easy",
      segments, // Array of segment objects
      workoutBody: workoutBodyRaw,
      date: dateRaw,
      catalogueWorkoutId: rawCatalogueId,
      segmentImport,
    } = body;

    const catalogueWorkoutId =
      typeof rawCatalogueId === "string" && rawCatalogueId.trim()
        ? rawCatalogueId.trim()
        : null;

    // Same calendar convention as plan workouts + Garmin push: YYYY-MM-DD → UTC noon via parseOptionalWorkoutDate.
    // If standalone builder omits date, default to UTC “today” so schedule + Connect stay aligned.
    const scheduleDate =
      parseOptionalWorkoutDate(dateRaw) ??
      parseOptionalWorkoutDate(ymdFromDate(new Date()));

    if (!title) {
      return NextResponse.json({ error: "Title is required" }, { status: 400 });
    }

    const parsedWorkoutBody =
      workoutBodyRaw != null ? parseWorkoutBody(workoutBodyRaw) : null;

    if (!parsedWorkoutBody && (!segments || segments.length === 0)) {
      return NextResponse.json(
        { error: "Provide workoutBody or at least one segment" },
        { status: 400 }
      );
    }

    const verbatimImport = segmentImport === "csv";
    const canonSegments = segments?.length
      ? canonicalizeSegmentsForPersist(
      (segments as Array<Record<string, unknown>>).map((seg, index) => ({
        stepOrder:
          typeof seg.stepOrder === "number" && Number.isFinite(seg.stepOrder)
            ? seg.stepOrder
            : index + 1,
        title: typeof seg.title === "string" ? seg.title : "Segment",
        durationType: seg.durationType === "TIME" ? "TIME" : "DISTANCE",
        durationValue: Number(seg.durationValue),
        targets: Array.isArray(seg.targets)
          ? (seg.targets as import("@/lib/training/prescription").WorkoutStep["targets"])
          : undefined,
        repeatCount:
          seg.repeatCount != null && Number.isFinite(Number(seg.repeatCount))
            ? Number(seg.repeatCount)
            : undefined,
        recoveryDurationType:
          typeof seg.recoveryDurationType === "string" ? seg.recoveryDurationType : null,
        recoveryDurationValue:
          seg.recoveryDurationValue != null && Number.isFinite(Number(seg.recoveryDurationValue))
            ? Number(seg.recoveryDurationValue)
            : null,
        notes: typeof seg.notes === "string" ? seg.notes : null,
      })),
      { verbatim: verbatimImport }
        )
      : [];

    // Create workout with segments
    const workout = await prisma.workouts.create({
      data: {
        id: `workout_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        title,
        description,
        workoutType: workoutType as any,
        athleteId: athlete.id,
        date: scheduleDate,
        catalogueWorkoutId,
        ...(parsedWorkoutBody
          ? { workoutBody: parsedWorkoutBody as Prisma.InputJsonValue }
          : {}),
        ...(canonSegments.length > 0
          ? {
              segments: {
                create: canonSegments.map((seg, index) => ({
            id: `segment_${Date.now()}_${index}_${Math.random().toString(36).substr(2, 9)}`,
            stepOrder: seg.stepOrder ?? index + 1,
            title: seg.title,
            durationType: seg.durationType,
            durationValue: seg.durationValue,
            targets:
              seg.targets == null
                ? Prisma.DbNull
                : (seg.targets as Prisma.InputJsonValue),
            repeatCount: seg.repeatCount ?? null,
            notes: null,
            paceTargetEncodingVersion: 2,
            recoveryDurationType: seg.recoveryDurationType ?? null,
            recoveryDurationValue: seg.recoveryDurationValue ?? null,
          })),
              },
            }
          : {}),
      },
      include: {
        segments: true,
      },
    });

    if (!workout.segments?.length && parsedWorkoutBody) {
      await ensureWorkoutSegmentsFromBody(workout.id);
    }

    if (workout.segments?.length) {
      const rows = [...workout.segments].sort((a, b) => a.stepOrder - b.stepOrder);
      await prisma.workouts.update({
        where: { id: workout.id },
        data: {
          segmentSnapshotJson: segmentSnapshotDocumentFromDbRows(
            rows.map((r) => ({
              stepOrder: r.stepOrder,
              title: r.title,
              durationType: r.durationType,
              durationValue: r.durationValue,
              targets: r.targets,
              repeatCount: r.repeatCount,
              notes: r.notes,
              paceTargetEncodingVersion: r.paceTargetEncodingVersion,
              recoveryDurationType: r.recoveryDurationType ?? null,
              recoveryDurationValue: r.recoveryDurationValue ?? null,
            })),
            "standalone_workout_post"
          ),
        },
      });
    }

    const refreshed = await prisma.workouts.findUnique({
      where: { id: workout.id },
      include: { segments: true },
    });

    return NextResponse.json({
      workout: refreshed ?? workout,
      garminPush: null,
    });
  } catch (error: any) {
    console.error("Error creating workout:", error);
    return NextResponse.json(
      { error: "Failed to create workout" },
      { status: 500 }
    );
  }
}
