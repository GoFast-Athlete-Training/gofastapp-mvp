/**
 * Materialize one `planned_workouts` row (+ planned_workout_segments) for a plan calendar day.
 * Resolves existing rows by `(athleteId, planId, date)` — never creates instance `workouts` rows.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { utcDateOnly } from "./plan-utils";
import {
  planScheduleDayForDateKey,
  type PlanScheduleDay,
} from "./plan-schedule";
import { planRaceScheduleContextFromPlan } from "./plan-race-schedule-context";
import { type WorkoutStep } from "./prescription";
import { metersToMiles } from "@/lib/pace-utils";
import {
  segmentSnapshotDocumentFromApiSegments,
  type SegmentSnapshotSource,
} from "./workout-segment-snapshot";
import { buildTempoPrescriptionGoalBenchmark } from "./goal-threshold-from-mp";
import { EASY_RUN_NOT_CONFIGURED } from "./run-type-config-validation";
import {
  snapPlannedWorkoutCatalogueCopy,
  plannedAthleteCopyUpdateFromCatalogue,
  type CatalogueAthleteCopySource,
} from "./catalogue-copy-snap";
import { loadCatalogueTitleByIdFromPlanSchedule } from "./catalogue-title-map";
import {
  athleteContextFromRow,
  prescribeCatalogueEntry,
} from "./standalone-catalogue-prescription";
import { buildScheduleNativeWorkoutSteps } from "./schedule-native-workout-steps";
import { resolveCatalogueWorkoutBody } from "./prescribe-workout-body";
import { type WorkoutBody, workoutBodyRequiresFiveKPace } from "./workout-body-types";

export class MaterializeWorkoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MaterializeWorkoutError";
  }
}

export const NO_PRESCRIPTION_STEPS = "NO_PRESCRIPTION_STEPS";
/** Race plan days use the segment builder — never catalogue materialize. */
export const RACE_DAY_USE_BUILDER = "RACE_DAY_USE_BUILDER";

export type MaterializeWorkoutForPlanDayResult = {
  plannedWorkoutId: string;
  /** @deprecated Use plannedWorkoutId — alias for callers during transition. */
  workoutId: string;
  status: "already_ready" | "materialized";
};

function enqueueCatalogueCopySnap(plannedWorkoutId: string): void {
  void snapPlannedWorkoutCatalogueCopy({ plannedWorkoutId, force: true }).catch((e) =>
    console.warn("snapPlannedWorkoutCatalogueCopy:", e)
  );
}

function utcDayBounds(d: Date): { gte: Date; lte: Date } {
  const x = utcDateOnly(d);
  const gte = new Date(x);
  gte.setUTCHours(0, 0, 0, 0);
  const lte = new Date(x);
  lte.setUTCHours(23, 59, 59, 999);
  return { gte, lte };
}

function parseDateParam(dateParam: string): Date {
  const s = dateParam.trim();
  if (!s) throw new MaterializeWorkoutError("date is required");
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return new Date(`${s}T12:00:00.000Z`);
  }
  const hasTz = /Z$/i.test(s) || /[+-]\d{2}:?\d{2}$/.test(s);
  const d = new Date(hasTz ? s : `${s}Z`);
  if (Number.isNaN(d.getTime())) throw new MaterializeWorkoutError("Invalid date");
  return d;
}

function plannedNeedsRematerialize(params: {
  existing: {
    catalogueWorkoutId: string | null;
    estimatedDistanceInMeters: number | null;
    segmentCount: number;
  };
  scheduled: PlanScheduleDay;
}): boolean {
  if (params.existing.segmentCount === 0) return true;
  const scheduledCat = params.scheduled.catalogueWorkoutId?.trim() ?? null;
  const existingCat = params.existing.catalogueWorkoutId?.trim() ?? null;
  // Week/day ingest writes explicit segments with catalogueWorkoutId cleared — never replace with catalogue prescribe.
  if (params.existing.segmentCount > 0 && existingCat === null) {
    return false;
  }
  if (scheduledCat !== existingCat) return true;
  const scheduledMeters = params.scheduled.estimatedDistanceInMeters;
  const existingMeters = params.existing.estimatedDistanceInMeters;
  if (
    scheduledMeters != null &&
    existingMeters != null &&
    Math.abs(scheduledMeters - existingMeters) > 80
  ) {
    return true;
  }
  return false;
}

function assertPrescriptionSteps(
  steps: WorkoutStep[],
  scheduled: PlanScheduleDay,
  dateKey: string
): void {
  if (steps.length > 0) return;
  throw new MaterializeWorkoutError(
    `${NO_PRESCRIPTION_STEPS}: Could not prescribe segments for ${scheduled.workoutType} on ${dateKey}. Check catalogue assignment and 5K pace.`
  );
}

async function createPlannedSegments(params: {
  tx: Prisma.TransactionClient;
  plannedWorkoutId: string;
  steps: WorkoutStep[];
  snapshotSource: SegmentSnapshotSource;
  scheduled: PlanScheduleDay;
  dateKey: string;
  goalRacePaceSecPerMile?: number | null;
  workoutBody?: WorkoutBody | null;
  athleteCopy?: import("./catalogue-copy-snap").PlannedAthleteCopyScalars | null;
}): Promise<void> {
  const { tx, plannedWorkoutId, steps, snapshotSource, scheduled, dateKey } = params;
  assertPrescriptionSteps(steps, scheduled, dateKey);
  const goalBenchmark =
    scheduled.workoutType === "Tempo"
      ? buildTempoPrescriptionGoalBenchmark({
          steps,
          goalRacePaceSecPerMile: params.goalRacePaceSecPerMile ?? null,
        })
      : null;
  const segmentRows: Prisma.planned_workout_segmentsCreateManyInput[] = steps.map((s) => ({
    plannedWorkoutId,
    stepOrder: s.stepOrder,
    title: s.title,
    intensity: s.intensity ?? undefined,
    durationType: s.durationType,
    durationValue: s.durationValue,
    targets: s.targets as object | undefined,
    repeatCount: s.repeatCount ?? undefined,
    recoveryDurationType: s.recoveryDurationType ?? undefined,
    recoveryDurationValue: s.recoveryDurationValue ?? undefined,
    paceTargetEncodingVersion: 2,
    updatedAt: new Date(),
  }));
  await tx.planned_workout_segments.createMany({ data: segmentRows });
  await tx.planned_workouts.update({
    where: { id: plannedWorkoutId },
    data: {
      segmentSnapshotJson: segmentSnapshotDocumentFromApiSegments(
        steps,
        snapshotSource,
        goalBenchmark
      ),
      ...(params.workoutBody
        ? { workoutBody: params.workoutBody as Prisma.InputJsonValue }
        : {}),
      ...(params.athleteCopy ? params.athleteCopy : {}),
      updatedAt: new Date(),
    },
  });
}

async function buildPrescriptionSteps(params: {
  scheduled: PlanScheduleDay;
  plan: Awaited<
    ReturnType<
      typeof prisma.training_plans.findFirst<{
        include: {
          athlete_race: {
            select: {
              goalTime: true;
              goalRacePace: true;
              goalDistance: true;
            };
          };
        };
      }>
    >
  >;
  race: {
    raceDate: Date;
    name: string;
    distanceMeters: number | null;
    distanceLabel: string | null;
  } | null;
  athlete: {
    fiveKPace: string | null;
    goalRacePace: number | null;
    paceAdjusterEasySecPerMile: number | null;
    paceAdjusterLongRunSecPerMile: number | null;
    paceAdjusterThresholdSecPerMile: number | null;
    paceAdjusterIntervalSecPerMile: number | null;
  } | null;
  presetPaceNudgeSecPerMile?: number | null;
}): Promise<{
  steps: WorkoutStep[];
  goalRacePaceSecPerMile: number | null;
  workoutBody: WorkoutBody | null;
  athleteCopy: ReturnType<typeof plannedAthleteCopyUpdateFromCatalogue> | null;
}> {
  const { scheduled, plan, race, athlete } = params;
  const presetPaceNudgeSecPerMile = params.presetPaceNudgeSecPerMile ?? 0;
  if (!plan) {
    throw new MaterializeWorkoutError("Plan not found");
  }

  const athleteFiveKPace = athlete?.fiveKPace?.trim() || null;

  const needsCatalogueAnchoredIT =
    (scheduled.workoutType === "Intervals" ||
      scheduled.workoutType === "Tempo") &&
    Boolean(scheduled.catalogueWorkoutId);
  const needsCatalogueAnchoredEasy =
    scheduled.workoutType === "Easy" && Boolean(scheduled.catalogueWorkoutId);
  const needsPace =
    scheduled.workoutType === "Easy" ||
    scheduled.workoutType === "LongRun" ||
    scheduled.workoutType === "Race" ||
    needsCatalogueAnchoredIT ||
    needsCatalogueAnchoredEasy;
  if (needsPace && !athleteFiveKPace) {
    throw new MaterializeWorkoutError(
      "Athlete.fiveKPace is missing; set 5K pace on your profile."
    );
  }

  let catalogueEntryForDay: Awaited<
    ReturnType<typeof prisma.workout_catalogue.findUnique>
  > = null;
  if (scheduled.catalogueWorkoutId) {
    catalogueEntryForDay = await prisma.workout_catalogue.findUnique({
      where: { id: scheduled.catalogueWorkoutId },
    });
    if (!catalogueEntryForDay) {
      throw new MaterializeWorkoutError(
        `Catalogue workout ${scheduled.catalogueWorkoutId} not found for ${scheduled.workoutType}.`
      );
    }
  }

  const miles = scheduled.estimatedDistanceInMeters / 1609.34;
  const catalogueBody = catalogueEntryForDay
    ? resolveCatalogueWorkoutBody(catalogueEntryForDay)
    : null;
  const catalogueNeedsFiveK = catalogueBody
    ? workoutBodyRequiresFiveKPace(catalogueBody)
    : true;

  if (!catalogueEntryForDay) {
    if (!athleteFiveKPace) {
      throw new MaterializeWorkoutError(
        "Athlete.fiveKPace is missing; set 5K pace on your profile."
      );
    }
    const nativeSteps = buildScheduleNativeWorkoutSteps({
      workoutType: scheduled.workoutType,
      miles,
      fiveKPace: athleteFiveKPace,
    });
    if (nativeSteps.length > 0) {
      return {
        steps: nativeSteps,
        goalRacePaceSecPerMile: null,
        workoutBody: null,
        athleteCopy: null,
      };
    }
    if (scheduled.workoutType === "Easy") {
      throw new MaterializeWorkoutError(EASY_RUN_NOT_CONFIGURED);
    }
    return { steps: [], goalRacePaceSecPerMile: null, workoutBody: null, athleteCopy: null };
  }

  if (catalogueNeedsFiveK && !athleteFiveKPace) {
    throw new MaterializeWorkoutError(
      "Athlete.fiveKPace is missing; set 5K pace on your profile."
    );
  }

  // Miles distribution (catalogue estimatedMiles + repeatCount override + WU/CD allocation) — future service; not wired here.

  const prescribed = prescribeCatalogueEntry({
    entry: catalogueEntryForDay,
    scheduleMiles: miles,
    athlete: athleteContextFromRow({
      fiveKPace: athleteFiveKPace ?? null,
      goalRacePace: athlete?.goalRacePace ?? null,
      paceAdjusterEasySecPerMile: athlete?.paceAdjusterEasySecPerMile ?? null,
      paceAdjusterLongRunSecPerMile: athlete?.paceAdjusterLongRunSecPerMile ?? null,
      paceAdjusterThresholdSecPerMile: athlete?.paceAdjusterThresholdSecPerMile ?? null,
      paceAdjusterIntervalSecPerMile: athlete?.paceAdjusterIntervalSecPerMile ?? null,
    }),
    goal: {
      goalTime: plan.athlete_race?.goalTime?.trim() || null,
      dbGoalRacePaceSecPerMile: plan.athlete_race?.goalRacePace ?? null,
      goalDistance: plan.athlete_race?.goalDistance ?? null,
      distanceMeters: race?.distanceMeters ?? null,
      distanceLabel: race?.distanceLabel ?? null,
    },
    planCycleIndex: scheduled.planCycleIndex ?? null,
    presetPaceNudgeSecPerMile,
  });

  return {
    steps: prescribed.steps,
    goalRacePaceSecPerMile: prescribed.goalRacePaceSecPerMile,
    workoutBody: prescribed.workoutBody,
    athleteCopy: plannedAthleteCopyUpdateFromCatalogue(
      catalogueEntryForDay as CatalogueAthleteCopySource
    ),
  };
}

function resultFromPlannedId(
  plannedWorkoutId: string,
  status: "already_ready" | "materialized"
): MaterializeWorkoutForPlanDayResult {
  return { plannedWorkoutId, workoutId: plannedWorkoutId, status };
}

const USER_OWNED_SEGMENT_SOURCES = new Set([
  "segments_put",
  "race_day_builder",
  "garmin_push",
  "standalone_workout_post",
  "group_workout_create",
  "club_planned_workout",
  "run_planned_workout",
]);

function segmentSnapshotSource(snapshot: unknown): string | null {
  if (!snapshot || typeof snapshot !== "object") return null;
  const source = (snapshot as { source?: unknown }).source;
  return typeof source === "string" ? source : null;
}

export async function materializeWorkoutForPlanDay(params: {
  planId: string;
  athleteId: string;
  /** `YYYY-MM-DD` (UTC) or full ISO datetime */
  dateParam: string;
  /**
   * Rebuild catalogue/schedule segments from Athlete.fiveKPace.
   * Leaves athlete-authored snapshots (ingest, race-day builder, manual segment edits) in place.
   */
  refreshFromAthleteFiveK?: boolean;
  /** Replace existing segments even when the day was athlete-authored or already matched. */
  forceRematerialize?: boolean;
}): Promise<MaterializeWorkoutForPlanDayResult> {
  const { planId, athleteId, dateParam } = params;
  const anchor = parseDateParam(dateParam.trim());
  const { gte, lte } = utcDayBounds(anchor);
  const dateKey = utcDateOnly(anchor).toISOString().slice(0, 10);

  const [plan, athleteRow] = await Promise.all([
    prisma.training_plans.findFirst({
      where: { id: planId, athleteId },
      include: {
        athlete_race: {
          select: {
            raceDate: true,
            name: true,
            distanceMeters: true,
            distanceLabel: true,
            goalTime: true,
            goalRacePace: true,
            goalDistance: true,
          },
        },
        race_registry: {
          select: {
            raceDate: true,
            name: true,
            distanceMeters: true,
            distanceLabel: true,
          },
        },
        athlete_preset: {
          select: { id: true },
        },
      },
    }),
    prisma.athlete.findUnique({
      where: { id: athleteId },
      select: {
        fiveKPace: true,
        goalRacePace: true,
        paceAdjusterEasySecPerMile: true,
        paceAdjusterLongRunSecPerMile: true,
        paceAdjusterThresholdSecPerMile: true,
        paceAdjusterIntervalSecPerMile: true,
      },
    }),
  ]);

  if (!plan) {
    throw new MaterializeWorkoutError("Plan not found");
  }

  const presetNudgeRow = plan.presetId
    ? await prisma.training_plan_preset.findUnique({
        where: { id: plan.presetId },
        select: { paceNudgeSecPerMile: true },
      })
    : null;
  const presetPaceNudgeSecPerMile = presetNudgeRow?.paceNudgeSecPerMile ?? 0;

  const raceCtx = planRaceScheduleContextFromPlan(plan);

  const race =
    plan.athlete_race != null
      ? {
          raceDate: plan.athlete_race.raceDate,
          name: plan.athlete_race.name,
          distanceMeters: plan.athlete_race.distanceMeters,
          distanceLabel: plan.athlete_race.distanceLabel ?? null,
        }
      : plan.race_registry != null
        ? {
            raceDate: plan.race_registry.raceDate,
            name: plan.race_registry.name,
            distanceMeters: plan.race_registry.distanceMeters,
            distanceLabel: plan.race_registry.distanceLabel ?? null,
          }
        : null;

  const catalogueTitleById = await loadCatalogueTitleByIdFromPlanSchedule(
    plan.planSchedule
  );

  const scheduled = planScheduleDayForDateKey({
    planStartDate: plan.startDate,
    planSchedule: plan.planSchedule,
    raceDate: raceCtx.raceDate,
    raceName: raceCtx.raceName,
    raceDistanceMiles: raceCtx.raceDistanceMiles,
    dateKey,
    maxWeekNumber: plan.totalWeeks,
    catalogueTitleById,
  });

  if (!scheduled) {
    throw new MaterializeWorkoutError("No scheduled workout for this date");
  }

  if (scheduled.title === "Rest") {
    throw new MaterializeWorkoutError("No scheduled workout for this date");
  }

  if (scheduled.workoutType === "Race") {
    const { ensureRacePlannedWorkoutFromScheduleDay } = await import(
      "@/lib/training/race-planned-workout-upsert"
    );
    const raceUpsert = await ensureRacePlannedWorkoutFromScheduleDay({
      athleteId,
      planId,
      day: scheduled,
      planTerminalAthleteRaceId: plan.athleteRaceId,
    });
    const raceExisting = await prisma.planned_workouts.findFirst({
      where: { id: raceUpsert.plannedWorkoutId },
      select: { id: true, _count: { select: { segments: true } } },
    });
    if (raceExisting && raceExisting._count.segments > 0) {
      enqueueCatalogueCopySnap(raceExisting.id);
      return resultFromPlannedId(raceExisting.id, "already_ready");
    }
    if (raceUpsert.status === "unchanged") {
      return resultFromPlannedId(raceUpsert.plannedWorkoutId, "already_ready");
    }
    return resultFromPlannedId(raceUpsert.plannedWorkoutId, "materialized");
  }

  let existing = await prisma.planned_workouts.findFirst({
    where: {
      planId,
      athleteId,
      date: { gte, lte },
    },
    select: {
      id: true,
      catalogueWorkoutId: true,
      estimatedDistanceInMeters: true,
      workoutPushed: true,
      segmentSnapshotJson: true,
      _count: { select: { segments: true } },
    },
  });

  const ownedSnapshot = USER_OWNED_SEGMENT_SOURCES.has(
    segmentSnapshotSource(existing?.segmentSnapshotJson) ?? ""
  );
  const refreshPace = params.refreshFromAthleteFiveK === true && !ownedSnapshot;
  const forceRematerialize = params.forceRematerialize === true;

  if (
    existing &&
    existing._count.segments > 0 &&
    !refreshPace &&
    !forceRematerialize &&
    !plannedNeedsRematerialize({
      existing: { ...existing, segmentCount: existing._count.segments },
      scheduled,
    })
  ) {
    enqueueCatalogueCopySnap(existing.id);
    return resultFromPlannedId(existing.id, "already_ready");
  }

  const { steps, goalRacePaceSecPerMile, workoutBody, athleteCopy } = await buildPrescriptionSteps({
    scheduled,
    plan,
    race,
    athlete: athleteRow,
    presetPaceNudgeSecPerMile,
  });
  assertPrescriptionSteps(steps, scheduled, dateKey);

  if (existing && (existing._count.segments > 0 || forceRematerialize)) {
    await prisma.planned_workout_segments.deleteMany({
      where: { plannedWorkoutId: existing.id },
    });
    await prisma.planned_workouts.update({
      where: { id: existing.id },
      data: {
        catalogueWorkoutId: scheduled.catalogueWorkoutId ?? null,
        estimatedDistanceInMeters: scheduled.estimatedDistanceInMeters,
        title: scheduled.title,
        workoutType: scheduled.workoutType,
        weekNumber: scheduled.weekNumber,
        dayAssigned: scheduled.dayAssigned,
        nOffset: scheduled.nOffset,
        planCycleIndex: scheduled.planCycleIndex,
        planDay: dateKey,
        updatedAt: new Date(),
        ...(existing.workoutPushed ? { workoutEditedAfterPush: true } : {}),
        ...(athleteCopy ?? {}),
      },
    });
  }

  if (existing) {
    await prisma.$transaction(async (tx) => {
      await createPlannedSegments({
        tx,
        plannedWorkoutId: existing!.id,
        steps,
        snapshotSource: "plan_day_materialize_existing",
        scheduled,
        dateKey,
        goalRacePaceSecPerMile,
        workoutBody,
        athleteCopy,
      });
    });
    enqueueCatalogueCopySnap(existing.id);
    return resultFromPlannedId(existing.id, "materialized");
  }

  const plannedWorkoutId = await prisma.$transaction(async (tx) => {
    const pw = await tx.planned_workouts.create({
      data: {
        title: scheduled.title,
        workoutType: scheduled.workoutType,
        athleteId,
        planId,
        date: scheduled.date,
        planDay: dateKey,
        estimatedDistanceInMeters: scheduled.estimatedDistanceInMeters,
        catalogueWorkoutId: scheduled.catalogueWorkoutId ?? null,
        weekNumber: scheduled.weekNumber,
        dayAssigned: scheduled.dayAssigned,
        nOffset: scheduled.nOffset,
        planCycleIndex: scheduled.planCycleIndex,
        ...(athleteCopy ?? {}),
        updatedAt: new Date(),
      },
    });

    await createPlannedSegments({
      tx,
      plannedWorkoutId: pw.id,
      steps,
      snapshotSource: "plan_day_materialize",
      scheduled,
      dateKey,
      goalRacePaceSecPerMile,
      workoutBody,
      athleteCopy,
    });

    return pw.id;
  });

  enqueueCatalogueCopySnap(plannedWorkoutId);
  return resultFromPlannedId(plannedWorkoutId, "materialized");
}
