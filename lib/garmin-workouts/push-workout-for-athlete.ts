import { prisma } from "@/lib/prisma";
import {
  assembleGarminWorkout,
  assembleGarminWorkoutFromWorkoutBody,
  type WorkoutSegment,
} from "@/lib/garmin-workouts/garmin-training-service";
import { workoutBodyFromJsonField } from "@/lib/training/workout-body-parse";
import {
  GarminApiError,
  createGarminTrainingApiForAthlete,
} from "@/lib/garmin-workouts/garmin-training-api";
import {
  deleteGarminScheduleIfPresent,
  scheduleFailureToGarminApiResult,
  scheduleWorkoutOnCalendar,
  type GarminScheduleClient,
} from "@/lib/garmin-workouts/garmin-schedule-service";
import type { GarminWorkout } from "@/lib/garmin-workouts/types";
import { GarminNotConnectedError, requireGarminTokenFresh } from "@/lib/domain-garmin";
import { dateForDayInWeek } from "@/lib/training/plan-schedule-dates";
import { dayNameToOurDow } from "@/lib/training/schedule-parser";
import { ymdFromDate } from "@/lib/training/plan-utils";
import { segmentSnapshotDocumentFromDbRows } from "@/lib/training/workout-segment-snapshot";
import { materializeWorkoutForPlanDay } from "@/lib/training/workout-materializer";
import {
  segmentsExpandedForGarminPush,
  type SegmentCanonicalizeInput,
} from "@/lib/training/segment-canonicalize";
import { garminPushTitleForPlannedWorkout, garminTitleForWorkout } from "@/lib/training/garmin-activity-match-helpers";
import { normalizePaceTargetEncodingVersion } from "@/lib/workout-generator/pace-calculator";
import {
  type PushWorkoutToGarminOptions,
  normalizePushWorkoutOptions,
} from "@/lib/garmin-workouts/garmin-calendar-state";

export type { PushWorkoutToGarminOptions };
export { garminCalendarSyncState, garminCalendarStateLabel } from "@/lib/garmin-workouts/garmin-calendar-state";

export type PushWorkoutForAthleteResult =
  | {
      ok: true;
      scheduledDate: string;
      workoutPushed: true;
      isUpdatedResend: boolean;
    }
  | {
      ok: false;
      code:
        | "not_found"
        | "no_segments"
        | "no_schedule_date"
        | "garmin_disconnected"
        | "garmin_api"
        | "other";
      message: string;
      garminStatus?: number;
    };

function garminScheduleYmdFromDate(date: Date): string {
  return ymdFromDate(date);
}

type DbSegmentForGarminPush = {
  stepOrder: number;
  title: string;
  intensity?: string | null;
  durationType: string;
  durationValue: number;
  targets: unknown;
  repeatCount: number | null;
  recoveryDurationType: string | null;
  recoveryDurationValue: number | null;
  paceTargetEncodingVersion: number | null;
};

function segmentCanonicalizeInputFromDb(seg: {
  stepOrder: number;
  title: string;
  intensity?: string | null;
  durationType: string;
  durationValue: number;
  targets: unknown;
  repeatCount: number | null;
  recoveryDurationType: string | null;
  recoveryDurationValue: number | null;
}): SegmentCanonicalizeInput {
  return {
    stepOrder: seg.stepOrder,
    title: seg.title,
    intensity: (seg.intensity as SegmentCanonicalizeInput["intensity"]) ?? null,
    durationType: seg.durationType === "TIME" ? "TIME" : "DISTANCE",
    durationValue: seg.durationValue,
    targets: seg.targets as SegmentCanonicalizeInput["targets"],
    repeatCount: seg.repeatCount ?? undefined,
    recoveryDurationType: seg.recoveryDurationType,
    recoveryDurationValue: seg.recoveryDurationValue,
  };
}

function workoutSegmentForGarminAssembly(
  seg: {
    id?: string;
    workoutId?: string;
    stepOrder: number;
    title?: string;
    intensity?: string | null;
    durationType: string;
    durationValue: number;
    targets?: unknown;
    repeatCount?: number | null;
    notes?: string;
    paceTargetEncodingVersion?: number;
    recoveryDurationType?: string | null;
    recoveryDurationValue?: number | null;
  },
  workoutId: string
): WorkoutSegment {
  return {
    id: seg.id ?? `garmin-${workoutId}-${seg.stepOrder}`,
    workoutId: seg.workoutId ?? workoutId,
    stepOrder: seg.stepOrder,
    title: seg.title ?? "Segment",
    intensity: seg.intensity ?? null,
    durationType: seg.durationType === "TIME" ? "TIME" : "DISTANCE",
    durationValue: seg.durationValue,
    targets: seg.targets as WorkoutSegment["targets"],
    repeatCount: seg.repeatCount ?? undefined,
    notes: seg.notes || undefined,
    paceTargetEncodingVersion: normalizePaceTargetEncodingVersion(
      seg.paceTargetEncodingVersion
    ),
    recoveryDurationType: seg.recoveryDurationType ?? undefined,
    recoveryDurationValue:
      seg.recoveryDurationValue != null ? seg.recoveryDurationValue : undefined,
  };
}

function garminWorkoutSegmentsForPush(
  dbSegments: DbSegmentForGarminPush[],
  workoutId: string
): WorkoutSegment[] {
  const encodingByStep = new Map(
    dbSegments.map((s) => [
      s.stepOrder,
      normalizePaceTargetEncodingVersion(s.paceTargetEncodingVersion),
    ])
  );
  const garminSegments = segmentsExpandedForGarminPush(
    dbSegments.map(segmentCanonicalizeInputFromDb),
    workoutId
  );
  return garminSegments.map((seg) =>
    workoutSegmentForGarminAssembly(
      {
        ...seg,
        paceTargetEncodingVersion:
          encodingByStep.get(seg.stepOrder) ??
          encodingByStep.get(Math.floor(seg.stepOrder)) ??
          2,
      },
      workoutId
    )
  );
}

function utcTodayYmd(): string {
  return ymdFromDate(new Date());
}

function segmentSnapshotFromWorkout(
  segments: Array<{
    stepOrder: number;
    title: string;
    durationType: string;
    durationValue: number;
    targets: unknown;
    repeatCount: number | null;
    notes: string | null;
    paceTargetEncodingVersion: number | null;
    recoveryDurationType?: string | null;
    recoveryDurationValue?: number | null;
  }>
) {
  return segmentSnapshotDocumentFromDbRows(
    [...segments].sort((a, b) => a.stepOrder - b.stepOrder).map((seg) => ({
      stepOrder: seg.stepOrder,
      title: seg.title,
      durationType: seg.durationType,
      durationValue: seg.durationValue,
      targets: seg.targets,
      repeatCount: seg.repeatCount,
      notes: seg.notes,
      paceTargetEncodingVersion: normalizePaceTargetEncodingVersion(
        seg.paceTargetEncodingVersion
      ),
      recoveryDurationType: seg.recoveryDurationType ?? null,
      recoveryDurationValue: seg.recoveryDurationValue ?? null,
    })),
    "garmin_push"
  );
}

/** Stamp only after Garmin accepts the workout and the calendar schedule. */
async function stampPlannedWorkoutPushed(params: {
  plannedWorkoutId: string;
  snapshot: ReturnType<typeof segmentSnapshotFromWorkout>;
  garminWorkoutId: number;
  garminScheduleId: number | null;
}): Promise<void> {
  await prisma.planned_workouts.update({
    where: { id: params.plannedWorkoutId },
    data: {
      workoutPushed: true,
      workoutEditedAfterPush: false,
      segmentSnapshotJson: params.snapshot,
      garminWorkoutId: params.garminWorkoutId,
      garminScheduleId: params.garminScheduleId,
      updatedAt: new Date(),
    },
  });
}

async function stampStandaloneWorkoutPushed(params: {
  workoutId: string;
  snapshot: ReturnType<typeof segmentSnapshotFromWorkout>;
  garminWorkoutId: number;
  garminScheduleId: number | null;
}): Promise<void> {
  await prisma.workouts.update({
    where: { id: params.workoutId },
    data: {
      workoutPushed: true,
      workoutEditedAfterPush: false,
      segmentSnapshotJson: params.snapshot,
      garminWorkoutId: params.garminWorkoutId,
      garminScheduleId: params.garminScheduleId,
      updatedAt: new Date(),
    },
  });
}

type GarminPushClient = GarminScheduleClient & {
  createWorkout: (workout: GarminWorkout) => Promise<{ workoutId: number }>;
  updateWorkout: (workoutId: number, workout: GarminWorkout) => Promise<void>;
};

export type GarminDeliveryResult =
  | {
      ok: true;
      garminWorkoutId: number;
      garminScheduleId: number | null;
      isUpdatedResend: boolean;
    }
  | {
      ok: false;
      code: "garmin_api";
      message: string;
      garminStatus?: number;
    };

/**
 * Update the stored Garmin workout when we already have its id.
 * Otherwise create one and remember the id before scheduling, so a failed
 * schedule does not create a second workout on the next send.
 * The saved title is the watch title. No "(Updated)" prefix.
 */
export async function upsertAndScheduleGarminWorkout(params: {
  client: GarminPushClient;
  payload: GarminWorkout;
  existingGarminWorkoutId: number | null;
  existingGarminScheduleId: number | null;
  scheduledDate: string;
  rememberWorkoutId: (garminWorkoutId: number) => Promise<void>;
}): Promise<GarminDeliveryResult> {
  const isUpdatedResend = params.existingGarminWorkoutId != null;
  let garminWorkoutId = params.existingGarminWorkoutId;
  try {
    if (garminWorkoutId != null) {
      await params.client.updateWorkout(garminWorkoutId, params.payload);
    } else {
      const created = await params.client.createWorkout(params.payload);
      garminWorkoutId = created?.workoutId ?? null;
      if (garminWorkoutId == null) {
        return {
          ok: false,
          code: "garmin_api",
          message: "Garmin did not return a workout id for scheduling",
        };
      }
      await params.rememberWorkoutId(garminWorkoutId);
    }
  } catch (error: unknown) {
    if (error instanceof GarminApiError) {
      return {
        ok: false,
        code: "garmin_api",
        message: error.details || "Garmin API error",
        garminStatus: error.status,
      };
    }
    throw error;
  }

  if (isUpdatedResend) {
    await deleteGarminScheduleIfPresent(params.client, params.existingGarminScheduleId);
  }

  const scheduleResult = await scheduleWorkoutOnCalendar(params.client, {
    garminWorkoutId,
    scheduledDate: params.scheduledDate,
  });
  if (!scheduleResult.ok) {
    const fail = scheduleFailureToGarminApiResult(scheduleResult);
    return {
      ok: false,
      code: fail.code,
      message: fail.message,
      garminStatus: fail.garminStatus,
    };
  }

  return {
    ok: true,
    garminWorkoutId,
    garminScheduleId: scheduleResult.garminScheduleId,
    isUpdatedResend,
  };
}

/**
 * Push a planned_workout prescribe tree to Garmin (canonical plan-day path).
 */
export async function pushPlannedWorkoutToGarminForAthlete(
  athleteId: string,
  plannedWorkoutId: string,
  optionsOrScheduleYmd?: string | PushWorkoutToGarminOptions
): Promise<PushWorkoutForAthleteResult> {
  const options = normalizePushWorkoutOptions(optionsOrScheduleYmd);

  try {
    const loadPlanned = () =>
      prisma.planned_workouts.findFirst({
        where: { id: plannedWorkoutId, athleteId },
        include: {
          segments: { orderBy: { stepOrder: "asc" } },
          training_plans: { select: { id: true, startDate: true } },
          workout_catalogue: { select: { title: true } },
        },
      });

    let planned = await loadPlanned();

    if (!planned) {
      return { ok: false, code: "not_found", message: "Planned workout not found" };
    }

    if (!planned.segments?.length && planned.planId && planned.date) {
      await materializeWorkoutForPlanDay({
        planId: planned.planId,
        athleteId,
        dateParam: ymdFromDate(planned.date),
      });
      planned = await loadPlanned();
    }

    if (!planned) {
      return { ok: false, code: "not_found", message: "Planned workout not found" };
    }

    const plannedBody = workoutBodyFromJsonField(planned.workoutBody);
    if (!plannedBody && !planned.segments?.length) {
      return { ok: false, code: "no_segments", message: "Workout has no prescribe body" };
    }

    let scheduledDate: string;
    if (options.scheduleDateYmdOverride?.trim()) {
      scheduledDate = options.scheduleDateYmdOverride.trim();
    } else if (
      planned.weekNumber != null &&
      planned.dayAssigned?.trim() &&
      planned.training_plans?.startDate
    ) {
      try {
        const ourDow = dayNameToOurDow(planned.dayAssigned);
        const canonical = dateForDayInWeek(
          planned.training_plans.startDate,
          planned.weekNumber,
          ourDow
        );
        scheduledDate = garminScheduleYmdFromDate(canonical);
      } catch {
        scheduledDate = garminScheduleYmdFromDate(planned.date);
      }
    } else {
      scheduledDate = garminScheduleYmdFromDate(planned.date);
    }

    const snapshot = planned.segments?.length
      ? segmentSnapshotFromWorkout(planned.segments)
      : segmentSnapshotDocumentFromDbRows([], "garmin_push");
    const token = await requireGarminTokenFresh(athleteId);

    const garminTitle =
      planned.cityRunMatchLabel?.trim() ||
      garminPushTitleForPlannedWorkout({
        title: planned.title,
        weekNumber: planned.weekNumber,
        dayAssigned: planned.dayAssigned,
        catalogueName: planned.workout_catalogue?.title ?? null,
        planId: planned.planId,
        workoutType: planned.workoutType,
        estimatedDistanceInMeters: planned.estimatedDistanceInMeters,
      });

    const garminWorkoutPayload = plannedBody
      ? assembleGarminWorkoutFromWorkoutBody({
          title: garminTitle,
          workoutType: planned.workoutType,
          body: plannedBody,
        })
      : assembleGarminWorkout({
          id: planned.id,
          title: garminTitle,
          workoutType: planned.workoutType,
          segments: garminWorkoutSegmentsForPush(planned.segments, planned.id),
        });

    const client = createGarminTrainingApiForAthlete(athleteId, token);
    const delivered = await upsertAndScheduleGarminWorkout({
      client,
      payload: garminWorkoutPayload,
      existingGarminWorkoutId: planned.garminWorkoutId ?? null,
      existingGarminScheduleId: planned.garminScheduleId ?? null,
      scheduledDate,
      rememberWorkoutId: async (garminWorkoutId) => {
        await prisma.planned_workouts.update({
          where: { id: planned.id },
          data: { garminWorkoutId },
        });
      },
    });
    if (!delivered.ok) return delivered;

    await stampPlannedWorkoutPushed({
      plannedWorkoutId: planned.id,
      snapshot,
      garminWorkoutId: delivered.garminWorkoutId,
      garminScheduleId: delivered.garminScheduleId,
    });

    return {
      ok: true,
      scheduledDate,
      workoutPushed: true,
      isUpdatedResend: delivered.isUpdatedResend,
    };
  } catch (error: unknown) {
    if (error instanceof GarminNotConnectedError) {
      return {
        ok: false,
        code: "garmin_disconnected",
        message: error.message,
      };
    }
    if (error instanceof GarminApiError) {
      return {
        ok: false,
        code: "garmin_api",
        message: error.details || "Garmin API error",
        garminStatus: error.status,
      };
    }
    const message = error instanceof Error ? error.message : "Unknown error";
    return { ok: false, code: "other", message };
  }
}

/**
 * Push a single workout to Garmin Training API for the owning athlete (no HTTP).
 * Plan days: resolves planned_workouts first; instance rows for standalone/spawned copies.
 */
export async function pushWorkoutToGarminForAthlete(
  athleteId: string,
  workoutId: string,
  optionsOrScheduleYmd?: string | PushWorkoutToGarminOptions
): Promise<PushWorkoutForAthleteResult> {
  const plannedFirst = await prisma.planned_workouts.findFirst({
    where: { id: workoutId, athleteId },
    select: { id: true },
  });
  if (plannedFirst) {
    return pushPlannedWorkoutToGarminForAthlete(athleteId, workoutId, optionsOrScheduleYmd);
  }

  const options = normalizePushWorkoutOptions(optionsOrScheduleYmd);

  try {
    const loadWorkout = () =>
      prisma.workouts.findFirst({
        where: { id: workoutId, athleteId },
        include: {
          segments: { orderBy: { stepOrder: "asc" } },
          training_plans: { select: { id: true, startDate: true } },
          workout_catalogue: { select: { title: true } },
          planned_workout: {
            select: { id: true, planId: true, date: true },
          },
        },
      });

    let workout = await loadWorkout();

    if (!workout) {
      return { ok: false, code: "not_found", message: "Workout not found" };
    }

    if (
      workout.plannedWorkoutId &&
      workout.planned_workout?.planId &&
      workout.planned_workout.date
    ) {
      return pushPlannedWorkoutToGarminForAthlete(
        athleteId,
        workout.plannedWorkoutId,
        optionsOrScheduleYmd
      );
    }

    if (!workout.segments?.length && workout.planId && workout.date) {
      const materialized = await materializeWorkoutForPlanDay({
        planId: workout.planId,
        athleteId,
        dateParam: ymdFromDate(workout.date),
      });
      return pushPlannedWorkoutToGarminForAthlete(
        athleteId,
        materialized.plannedWorkoutId,
        optionsOrScheduleYmd
      );
    }

    const workoutBody = workout
      ? workoutBodyFromJsonField(workout.workoutBody)
      : null;
    if (!workoutBody && !workout?.segments?.length) {
      return { ok: false, code: "no_segments", message: "Workout has no prescribe body" };
    }

    let scheduledDate: string;
    if (options.scheduleDateYmdOverride?.trim()) {
      scheduledDate = options.scheduleDateYmdOverride.trim();
    } else if (
      workout.planId &&
      workout.weekNumber != null &&
      workout.dayAssigned?.trim() &&
      workout.training_plans?.startDate
    ) {
      try {
        const ourDow = dayNameToOurDow(workout.dayAssigned);
        const canonical = dateForDayInWeek(
          workout.training_plans.startDate,
          workout.weekNumber,
          ourDow
        );
        scheduledDate = garminScheduleYmdFromDate(canonical);
      } catch {
        if (!workout.date) {
          return {
            ok: false,
            code: "no_schedule_date",
            message:
              "Workout must have a scheduled date to add to your Garmin calendar.",
          };
        }
        scheduledDate = garminScheduleYmdFromDate(workout.date);
      }
    } else if (workout.date) {
      scheduledDate = garminScheduleYmdFromDate(workout.date);
    } else {
      scheduledDate = utcTodayYmd();
    }

    const token = await requireGarminTokenFresh(athleteId);

    const garminTitle =
      workout.planId != null
        ? garminPushTitleForPlannedWorkout({
            title: workout.title,
            weekNumber: workout.weekNumber,
            dayAssigned: workout.dayAssigned,
            catalogueName: workout.workout_catalogue?.title ?? null,
            planId: workout.planId,
            workoutType: workout.workoutType,
            estimatedDistanceInMeters: workout.estimatedDistanceInMeters,
          })
        : garminTitleForWorkout({
            title: workout.title,
            weekNumber: workout.weekNumber,
          });

    const garminWorkoutPayload = workoutBody
      ? assembleGarminWorkoutFromWorkoutBody({
          title: garminTitle,
          workoutType: workout.workoutType,
          description: workout.description || undefined,
          body: workoutBody,
        })
      : assembleGarminWorkout({
          id: workout.id,
          title: garminTitle,
          workoutType: workout.workoutType,
          description: workout.description || undefined,
          segments: garminWorkoutSegmentsForPush(workout.segments, workout.id),
        });

    const client = createGarminTrainingApiForAthlete(athleteId, token);
    const snapshot = workout.segments?.length
      ? segmentSnapshotFromWorkout(workout.segments)
      : segmentSnapshotDocumentFromDbRows([], "garmin_push");
    const delivered = await upsertAndScheduleGarminWorkout({
      client,
      payload: garminWorkoutPayload,
      existingGarminWorkoutId: workout.garminWorkoutId ?? null,
      existingGarminScheduleId: workout.garminScheduleId ?? null,
      scheduledDate,
      rememberWorkoutId: async (garminWorkoutId) => {
        await prisma.workouts.update({
          where: { id: workout.id },
          data: { garminWorkoutId },
        });
      },
    });
    if (!delivered.ok) return delivered;

    await stampStandaloneWorkoutPushed({
      workoutId: workout.id,
      snapshot,
      garminWorkoutId: delivered.garminWorkoutId,
      garminScheduleId: delivered.garminScheduleId,
    });

    return {
      ok: true,
      scheduledDate,
      workoutPushed: true,
      isUpdatedResend: delivered.isUpdatedResend,
    };
  } catch (error: unknown) {
    if (error instanceof GarminNotConnectedError) {
      return {
        ok: false,
        code: "garmin_disconnected",
        message: error.message,
      };
    }
    if (error instanceof GarminApiError) {
      return {
        ok: false,
        code: "garmin_api",
        message: error.details || "Garmin API error",
        garminStatus: error.status,
      };
    }
    const message = error instanceof Error ? error.message : "Unknown error";
    return { ok: false, code: "other", message };
  }
}
