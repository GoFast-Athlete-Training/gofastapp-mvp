/**
 * Activity-to-segment parser + mutation service.
 *
 * Raw Garmin detail stays on athlete_activities.detailData.
 * After match, normalized activity laps are assigned to ordered workout_segments
 * and persisted as workout_segment_laps + segment actuals.
 */

import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import {
  assignLapsToSegments,
  type LapAssignment,
  type LapAssignmentMode,
} from "./lap-data-to-workout";
import {
  normalizeActivityLapsPreferDetail,
  type DerivedLap,
} from "./lap-converter";
import {
  normalizePaceTargetEncodingVersion,
  storedPaceSecondsKmToSecondsPerMile,
} from "@/lib/workout-generator/pace-calculator";
import { ensureWorkoutSegmentsFromBody } from "@/lib/training/sync-segments-from-body";

export type SegmentExecutionStatus = "ALIGNED" | "ALIGNMENT_FAILED";

export type SegmentExecutionResult =
  | {
      ok: true;
      status: "ALIGNED";
      mode: LapAssignmentMode;
      lapCount: number;
      segmentCount: number;
    }
  | {
      ok: false;
      status: "NO_DETAIL" | "NO_WORKOUT" | "NO_SEGMENTS" | "NO_LAPS" | "ALIGNMENT_FAILED";
      lapCount?: number;
      segmentCount?: number;
      message: string;
    };

type BaseSeg = {
  id: string;
  stepOrder: number;
  title: string;
  durationType: string;
  durationValue: number;
  repeatCount: number | null;
  targets: Prisma.JsonValue;
  paceTargetEncodingVersion: number;
  recoveryDurationType?: string | null;
  recoveryDurationValue?: number | null;
};

function paceTargetSecPerMileFromTargets(
  targets: unknown,
  paceTargetEncodingVersion: number
): number | null {
  if (!Array.isArray(targets) || targets.length === 0) return null;
  const t = targets[0] as { type?: string; valueLow?: number; value?: number };
  if (!t?.type || String(t.type).toUpperCase() !== "PACE") return null;
  const low = t.valueLow ?? t.value;
  if (low == null || typeof low !== "number" || low <= 0) return null;
  const enc = normalizePaceTargetEncodingVersion(paceTargetEncodingVersion);
  return Math.round(storedPaceSecondsKmToSecondsPerMile(low, enc));
}

function recomputeSegmentAggregates(laps: DerivedLap[]) {
  let totalDur = 0;
  let totalDist = 0;
  let paceWeighted = 0;
  let paceW = 0;
  for (const l of laps) {
    if (l.durationSeconds > 0) totalDur += l.durationSeconds;
    if (l.distanceMiles != null && l.distanceMiles > 0) {
      totalDist += l.distanceMiles;
    }
    if (l.avgPaceSecPerMile != null && l.durationSeconds > 0) {
      paceWeighted += l.avgPaceSecPerMile * l.durationSeconds;
      paceW += l.durationSeconds;
    }
  }
  const pace = paceW > 0 ? Math.round(paceWeighted / paceW) : null;
  return {
    actualPaceSecPerMile: pace,
    actualDistanceMiles:
      totalDist > 0 ? Math.round(totalDist * 100) / 100 : null,
    actualDurationSeconds: totalDur > 0 ? Math.round(totalDur) : null,
  };
}

async function mutateSegmentExecution(params: {
  activityId: string;
  workout: {
    id: string;
    workoutType: string;
    segments: BaseSeg[];
  };
  derived: DerivedLap[];
  assignment: LapAssignment;
}): Promise<void> {
  const { activityId, workout, derived, assignment } = params;
  const { mode, bySegment } = assignment;

  const toUpsert: Prisma.workout_segment_lapsCreateManyInput[] = [];
  for (const [segmentId, laps] of bySegment) {
    for (const d of laps) {
      toUpsert.push({
        id: randomUUID(),
        activityId,
        segmentId,
        lapIndex: d.lapIndex,
        startTimeInSeconds: d.startTimeInSeconds,
        endTimeInSeconds: d.endTimeInSeconds,
        avgPaceSecPerMile: d.avgPaceSecPerMile,
        avgHeartRate: d.avgHeartRate,
        distanceMiles: d.distanceMiles,
        durationSeconds: d.durationSeconds,
      });
    }
  }

  const newLapIndexes = toUpsert.map((row) => row.lapIndex);

  await prisma.$transaction(async (tx) => {
    if (newLapIndexes.length > 0) {
      await tx.workout_segment_laps.deleteMany({
        where: {
          activityId,
          segment: { workoutId: workout.id },
          lapIndex: { notIn: newLapIndexes },
        },
      });
    } else {
      await tx.workout_segment_laps.deleteMany({
        where: {
          activityId,
          segment: { workoutId: workout.id },
        },
      });
    }

    for (const row of toUpsert) {
      await tx.workout_segment_laps.upsert({
        where: {
          activityId_lapIndex: {
            activityId,
            lapIndex: row.lapIndex,
          },
        },
        create: row,
        update: {
          segmentId: row.segmentId,
          startTimeInSeconds: row.startTimeInSeconds,
          endTimeInSeconds: row.endTimeInSeconds,
          avgPaceSecPerMile: row.avgPaceSecPerMile,
          avgHeartRate: row.avgHeartRate,
          distanceMiles: row.distanceMiles,
          durationSeconds: row.durationSeconds,
          updatedAt: new Date(),
        },
      });
    }

    for (const seg of workout.segments) {
      const ls = bySegment.get(seg.id) ?? [];
      if (ls.length === 0) continue;
      const agg = recomputeSegmentAggregates(ls);
      await tx.workout_segments.update({
        where: { id: seg.id },
        data: {
          ...agg,
          updatedAt: new Date(),
        },
      });
    }

    await tx.workouts.update({
      where: { id: workout.id },
      data: {
        segmentExecutionStatus: "ALIGNED",
        segmentExecutionLapCount: derived.length,
        segmentExecutionSegmentCount: workout.segments.length,
        splitsStamped: toUpsert.length > 0,
        updatedAt: new Date(),
      },
    });
  });
}

async function recordAlignmentFailure(params: {
  workout: { id: string };
  lapCount: number;
  segmentCount: number;
}): Promise<void> {
  await prisma.workouts.update({
    where: { id: params.workout.id },
    data: {
      segmentExecutionStatus: "ALIGNMENT_FAILED",
      segmentExecutionLapCount: params.lapCount,
      segmentExecutionSegmentCount: params.segmentCount,
      updatedAt: new Date(),
    },
  });
}

/**
 * Parse raw activity detail into segment execution for a matched workout.
 */
export async function parseActivityToSegmentExecution(params: {
  activityId: string;
  workoutId?: string;
}): Promise<SegmentExecutionResult> {
  const activity = await prisma.athlete_activities.findUnique({
    where: { id: params.activityId },
    select: { id: true, detailData: true, fitLapData: true },
  });
  if (!activity) {
    return {
      ok: false,
      status: "NO_DETAIL",
      message: "Activity not found",
    };
  }

  const workout = params.workoutId
    ? await prisma.workouts.findUnique({
        where: { id: params.workoutId },
        include: { segments: { orderBy: { stepOrder: "asc" } } },
      })
    : await prisma.workouts.findFirst({
        where: { garminDetailActivityId: params.activityId },
        include: { segments: { orderBy: { stepOrder: "asc" } } },
      });

  if (!workout) {
    return {
      ok: false,
      status: "NO_WORKOUT",
      message: "No matched workout for activity",
    };
  }

  if (workout.garminDetailActivityId && workout.garminDetailActivityId !== params.activityId) {
    return {
      ok: false,
      status: "NO_WORKOUT",
      message: "Activity is not matched to this workout",
    };
  }

  if (!workout.segments.length) {
    await ensureWorkoutSegmentsFromBody(workout.id);
    const reloaded = await prisma.workouts.findUnique({
      where: { id: workout.id },
      include: { segments: { orderBy: { stepOrder: "asc" } } },
    });
    if (reloaded) {
      workout.segments = reloaded.segments;
    }
  }

  if (!workout.segments.length) {
    await recordAlignmentFailure({
      workout,
      lapCount: 0,
      segmentCount: 0,
    });
    return {
      ok: false,
      status: "NO_SEGMENTS",
      message: "Workout has no prescribed body",
    };
  }

  const derived = normalizeActivityLapsPreferDetail({
    detailData: activity.detailData,
    fitLapData: activity.fitLapData,
  });
  if (derived.length === 0) {
    const hasAnyLapSource =
      (activity.detailData != null && typeof activity.detailData === "object") ||
      (activity.fitLapData != null && typeof activity.fitLapData === "object");
    await recordAlignmentFailure({
      workout,
      lapCount: 0,
      segmentCount: workout.segments.length,
    });
    return {
      ok: false,
      status: hasAnyLapSource ? "NO_LAPS" : "NO_DETAIL",
      lapCount: 0,
      segmentCount: workout.segments.length,
      message: hasAnyLapSource
        ? "Activity has no usable laps"
        : "No activity detail or FIT laps available",
    };
  }

  const baseSegments: BaseSeg[] = workout.segments.map((s) => ({
    id: s.id,
    stepOrder: s.stepOrder,
    title: s.title,
    durationType: s.durationType,
    durationValue: s.durationValue,
    repeatCount: s.repeatCount,
    targets: s.targets,
    paceTargetEncodingVersion: s.paceTargetEncodingVersion,
    recoveryDurationType: s.recoveryDurationType,
    recoveryDurationValue: s.recoveryDurationValue,
  }));

  const assignment = assignLapsToSegments(
    derived,
    baseSegments,
    workout.workoutType
  );

  if (!assignment) {
    await recordAlignmentFailure({
      workout,
      lapCount: derived.length,
      segmentCount: workout.segments.length,
    });
    console.warn(
      `[activityToSegment] alignment_failed activity=${params.activityId} workout=${workout.id} type=${workout.workoutType} laps=${derived.length} segments=${workout.segments.length}`
    );
    return {
      ok: false,
      status: "ALIGNMENT_FAILED",
      lapCount: derived.length,
      segmentCount: workout.segments.length,
      message: `Activity laps (${derived.length}) did not match planned steps (${workout.segments.length})`,
    };
  }

  await mutateSegmentExecution({
    activityId: params.activityId,
    workout: {
      id: workout.id,
      workoutType: workout.workoutType,
      segments: baseSegments,
    },
    derived,
    assignment,
  });

  console.log(
    `[activityToSegment] aligned activity=${params.activityId} workout=${workout.id} mode=${assignment.mode} laps=${derived.length}`
  );

  return {
    ok: true,
    status: "ALIGNED",
    mode: assignment.mode,
    lapCount: derived.length,
    segmentCount: workout.segments.length,
  };
}

/** Resolve workout from matched activity and parse segment execution. */
export async function parseMatchedActivityToSegmentExecution(
  activityId: string
): Promise<SegmentExecutionResult> {
  return parseActivityToSegmentExecution({ activityId });
}
