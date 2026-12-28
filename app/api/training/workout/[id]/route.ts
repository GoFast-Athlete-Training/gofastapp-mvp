export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAthleteFromBearer } from "@/lib/training/require-athlete";
import type { WorkoutStep } from "@/lib/training/prescription";
import { prescribeCatalogueEntry } from "@/lib/training/standalone-catalogue-prescription";
import { resolveGoalRacePace } from "@/lib/training/goal-pace-calculator";
import { cycleIndexFromScheduleForDay, dayNameToOurDow } from "@/lib/training/schedule-parser";
import { parsePaceToSecondsPerMile } from "@/lib/workout-generator/pace-calculator";
import { newEntityId } from "@/lib/training/new-entity-id";
import { metersToMiles } from "@/lib/pace-utils";
import type { Prisma, WorkoutType } from "@prisma/client";
import { segmentSnapshotDocumentFromApiSegments, goalBenchmarkFromSegmentSnapshot } from "@/lib/training/workout-segment-snapshot";
import { buildTempoPrescriptionGoalBenchmark } from "@/lib/training/goal-threshold-from-mp";
import {
  deriveWorkRepBeatSecPerMile,
  loadWorkoutPerformanceSignals,
} from "@/lib/training/workout-pace-performance";
import { isStructuredPlanWeek } from "@/lib/training/plan-schedule-schema";
import { parseEasyRunConfigJson } from "@/lib/training/easy-run-config";
import { parseAthletePaceAdjuster } from "@/lib/training/athlete-pace-adjuster";
import { ensureWorkoutPrescriptionNarrative } from "@/lib/training/prescription-narrative-service";
import { computeWorkoutPerformanceAnalysis } from "@/lib/training/workout-performance-analysis";
import { firstWorkPaceOffset } from "@/lib/training/catalogue-body-miles";
import {
  restampRepeatedRepsIfNeeded,
  retrySegmentBoltIfNeeded,
} from "@/lib/training/load-workout-analysis";
import { loadPlannedWorkoutDetailForAthlete } from "@/lib/training/planned-workout-detail";
import { resolveReadableWorkoutAthleteId, resolveWorkoutOwnerAthleteId } from "@/lib/training/gfwm-workout-read-access";

type Ctx = { params: Promise<{ id: string }> };

const METERS_PER_MILE = 1609.34;

function scheduleStringForPlanWeek(
  planSchedule: unknown,
  weekNumber: number
): string | null {
  if (!planSchedule || !Array.isArray(planSchedule)) return null;
  const entry = planSchedule.find(
    (w) =>
      w &&
      typeof w === "object" &&
      Number((w as Record<string, unknown>).weekNumber) === weekNumber
  ) as Record<string, unknown> | undefined;
  const s = entry?.schedule;
  return typeof s === "string" ? s : null;
}


function planCycleIndexFromStructuredSchedule(
  planSchedule: unknown,
  weekNumber: number,
  dayAssigned: string,
  workoutType: WorkoutType
): number | null {
  if (!planSchedule || !Array.isArray(planSchedule)) return null;
  const entry = planSchedule.find(
    (w) =>
      w &&
      typeof w === "object" &&
      Number((w as Record<string, unknown>).weekNumber) === weekNumber
  );
  if (!isStructuredPlanWeek(entry)) return null;
  let dowOur: number;
  try {
    dowOur = dayNameToOurDow(dayAssigned.trim());
  } catch {
    return null;
  }
  for (const slot of entry.days) {
    if (slot.dow !== dowOur) continue;
    if (slot.workoutType !== workoutType) continue;
    if (slot.planCycleIndex == null) return null;
    return slot.planCycleIndex;
  }
  return null;
}

/** Plan-frozen cycle index for I/T/LR(mp); omit return → legacy Garmin-completion rotation. */
function resolvedPlanCycleIndexForWorkout(params: {
  planCycleIndex: number | null;
  weekNumber: number | null;
  dayAssigned: string | null;
  workoutType: WorkoutType;
  planSchedule: unknown;
}): number | undefined {
  if (
    params.planCycleIndex != null &&
    Number.isFinite(params.planCycleIndex)
  ) {
    return params.planCycleIndex;
  }
  if (
    params.workoutType !== "Intervals" &&
    params.workoutType !== "Tempo" &&
    params.workoutType !== "LongRun"
  ) {
    return undefined;
  }
  if (params.weekNumber == null || !params.dayAssigned?.trim()) {
    return undefined;
  }
  const structured = planCycleIndexFromStructuredSchedule(
    params.planSchedule,
    params.weekNumber,
    params.dayAssigned.trim(),
    params.workoutType
  );
  if (
    structured != null &&
    Number.isFinite(structured)
  ) {
    return structured;
  }
  const schedule = scheduleStringForPlanWeek(
    params.planSchedule,
    params.weekNumber
  );
  if (!schedule) return undefined;
  const idx = cycleIndexFromScheduleForDay({
    schedule,
    dayAssigned: params.dayAssigned,
    workoutType: params.workoutType,
  });
  if (idx === null) return undefined;
  return idx;
}


/**
 * GET /api/training/workout/[id]
 * Workout + segments. Lazy create when empty: catalogue-backed workouts + 5K anchor;
 * Intervals/Tempo require linked catalogue row.
 */
export async function GET(request: NextRequest, context: Ctx) {
  try {
    const auth = await requireAthleteFromBearer(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { id } = await context.params;

    const readScope = await resolveReadableWorkoutAthleteId(id, auth.athlete.id);
    if (!readScope) {
      const ownerAthleteId = await resolveWorkoutOwnerAthleteId(id);
      if (!ownerAthleteId) {
        return NextResponse.json({ error: "Workout not found" }, { status: 404 });
      }
      return NextResponse.json(
        {
          error: "This workout is only visible to the runner and their GoFast With Me members.",
        },
        { status: 403 }
      );
    }
    const scopedAthleteId = readScope.athleteId;

    const athleteRow = await prisma.athlete.findUnique({
      where: { id: scopedAthleteId },
      select: {
        fiveKPace: true,
        goalRacePace: true,
        paceAdjusterEasySecPerMile: true,
        paceAdjusterLongRunSecPerMile: true,
        paceAdjusterThresholdSecPerMile: true,
        paceAdjusterIntervalSecPerMile: true,
      },
    });

    const loadWorkout = () =>
      prisma.workouts.findFirst({
        where: { id, athleteId: scopedAthleteId },
        include: {
          segments: {
            orderBy: { stepOrder: "asc" },
            include: {
              segment_laps: { orderBy: { lapIndex: "asc" } },
            },
          },
          workout_catalogue: true,
          training_plans: {
            select: {
              id: true,
              name: true,
              totalWeeks: true,
              goalRaceTime: true,
              lifecycleStatus: true,
              planSchedule: true,
              easyRunConfig: true,
              athlete_race: {
                select: {
                  goalTime: true,
                  goalRacePace: true,
                  goalDistance: true,
                },
              },
              race_registry: {
                select: {
                  distanceMeters: true,
                  distanceLabel: true,
                },
              },
            },
          },
          garmin_detail_activity: {
            select: {
              id: true,
              activityName: true,
              activityType: true,
              startTime: true,
              ingestionStatus: true,
              distance: true,
              duration: true,
              averageSpeed: true,
              detailData: true,
              fitLapData: true,
              hydratedAt: true,
            },
          },
          city_runs: {
            select: { id: true, runDay: true, createdAt: true },
            orderBy: { createdAt: "desc" },
            take: 3,
          },
        },
      });

    let workout = await loadWorkout();
    if (workout && (await retrySegmentBoltIfNeeded(workout))) {
      workout = await loadWorkout();
    } else if (workout && (await restampRepeatedRepsIfNeeded(workout))) {
      workout = await loadWorkout();
    }

    if (!workout) {
      const plannedDetail = await loadPlannedWorkoutDetailForAthlete({
        plannedWorkoutId: id,
        athleteId: scopedAthleteId,
      });
      if (!plannedDetail) {
        return NextResponse.json({ error: "Workout not found" }, { status: 404 });
      }

      const performanceAnalysis = computeWorkoutPerformanceAnalysis({
        workoutType: plannedDetail.workoutType,
        targetPaceSecPerMile: plannedDetail.targetPaceSecPerMile,
        targetPaceSecPerMileHigh: plannedDetail.targetPaceSecPerMileHigh,
        paceDeltaSecPerMile: plannedDetail.paceDeltaSecPerMile,
        actualAvgPaceSecPerMile: plannedDetail.actualAvgPaceSecPerMile,
        actualDistanceMeters: plannedDetail.actualDistanceMeters,
        actualDurationSeconds: plannedDetail.actualDurationSeconds,
        estimatedDistanceInMeters: plannedDetail.estimatedDistanceInMeters,
        completedActivityDetailJson: plannedDetail.completedActivityDetailJson,
        garminDetailActivityId: plannedDetail.garminDetailActivityId,
        garmin_detail_activity: plannedDetail.garmin_detail_activity,
        segmentExecutionStatus: plannedDetail.segmentExecutionStatus,
        segmentExecutionLapCount: plannedDetail.segmentExecutionLapCount,
        segmentExecutionSegmentCount: plannedDetail.segmentExecutionSegmentCount,
        segments: plannedDetail.segments.map((s) => ({
          id: s.id,
          title: s.title,
          stepOrder: s.stepOrder,
          targets: s.targets,
          paceTargetEncodingVersion: s.paceTargetEncodingVersion,
          actualPaceSecPerMile: s.actualPaceSecPerMile,
          actualDurationSeconds: s.actualDurationSeconds,
          actualDistanceMiles: s.actualDistanceMiles,
          segment_laps: "segment_laps" in s ? s.segment_laps : [],
        })),
      });

      const linkedRace = plannedDetail.training_plans?.athlete_race ?? null;
      const goalFinishTime = linkedRace?.goalTime?.trim() || null;
      const goalRacePaceSecPerMile = resolveGoalRacePace({
        goalTime: goalFinishTime,
        dbGoalRacePaceSecPerMile: linkedRace?.goalRacePace ?? null,
        athleteSnapGoalRacePace: athleteRow?.goalRacePace ?? null,
        distanceMeters:
          plannedDetail.training_plans?.race_registry?.distanceMeters != null
            ? Number(plannedDetail.training_plans.race_registry.distanceMeters)
            : null,
        distanceLabel: plannedDetail.training_plans?.race_registry?.distanceLabel ?? null,
        goalDistance: linkedRace?.goalDistance ?? null,
      }).goalPaceSecPerMile;

      const workRepBeatSecPerMile = deriveWorkRepBeatSecPerMile(
        performanceAnalysis.phaseAwareLaps
      );

      const performanceSignals = await loadWorkoutPerformanceSignals({
        athleteId: scopedAthleteId,
        workout: {
          workoutType: plannedDetail.workoutType,
          paceSecPerMile: plannedDetail.actualAvgPaceSecPerMile,
          paceDeltaSecPerMile: plannedDetail.paceDeltaSecPerMile,
          creditedFiveKPaceSecPerMile: plannedDetail.creditedFiveKPaceSecPerMile,
          creditedThresholdPaceSecPerMile: plannedDetail.creditedThresholdPaceSecPerMile,
          goalRacePaceSecPerMile,
          intervalsCatalogueOffsetSecPerMile:
            firstWorkPaceOffset(plannedDetail.workout_catalogue?.workoutBody) ?? null,
          workRepBeatSecPerMile,
        },
      });

      return NextResponse.json({
        workout: {
          ...plannedDetail,
          catalogueName: plannedDetail.workout_catalogue?.title ?? null,
          paceAnchor: null,
          tempoGoalBenchmark: plannedDetail.tempoGoalBenchmark,
          goalRacePaceSecPerMile,
          profileFiveKPace: athleteRow?.fiveKPace?.trim() || null,
        },
        performanceAnalysis,
        performanceSignals,
      });
    }

    const anchorPaceStr = athleteRow?.fiveKPace?.trim() || null;

    if (workout.segments.length === 0 && anchorPaceStr) {
      try {
        const workoutId = workout.id;
        const anchorSecondsPerMile = parsePaceToSecondsPerMile(anchorPaceStr);
        const scheduleMiles = Math.max(
          1,
          (workout.estimatedDistanceInMeters ?? 0) / METERS_PER_MILE
        );

        let apiSegs: WorkoutStep[] | null = null;

        const planCycleIndex = resolvedPlanCycleIndexForWorkout({
          planCycleIndex: workout.planCycleIndex ?? null,
          weekNumber: workout.weekNumber ?? null,
          dayAssigned: workout.dayAssigned ?? null,
          workoutType: workout.workoutType,
          planSchedule: workout.training_plans?.planSchedule ?? null,
        });

        const dm = workout.training_plans?.race_registry?.distanceMeters;
        const linkedRace = workout.training_plans?.athlete_race ?? null;
        const goalFinishTime = linkedRace?.goalTime?.trim() || null;
        const racePaceSecondsPerMile = resolveGoalRacePace({
          goalTime: goalFinishTime,
          dbGoalRacePaceSecPerMile: linkedRace?.goalRacePace ?? null,
          athleteSnapGoalRacePace: athleteRow?.goalRacePace ?? null,
          distanceMeters: dm != null ? Number(dm) : null,
          distanceLabel: workout.training_plans?.race_registry?.distanceLabel ?? null,
          goalDistance: linkedRace?.goalDistance ?? null,
        }).goalPaceSecPerMile;

        if (workout.catalogueWorkoutId && workout.workout_catalogue) {
          apiSegs = prescribeCatalogueEntry({
            entry: workout.workout_catalogue,
            scheduleMiles,
            athlete: {
              fiveKPace: athleteRow?.fiveKPace ?? null,
              goalRacePace: athleteRow?.goalRacePace ?? null,
              paceAdjusterEasySecPerMile: athleteRow?.paceAdjusterEasySecPerMile ?? null,
              paceAdjusterLongRunSecPerMile: athleteRow?.paceAdjusterLongRunSecPerMile ?? null,
              paceAdjusterThresholdSecPerMile: athleteRow?.paceAdjusterThresholdSecPerMile ?? null,
              paceAdjusterIntervalSecPerMile: athleteRow?.paceAdjusterIntervalSecPerMile ?? null,
            },
            goal: {
              goalTime: goalFinishTime,
              dbGoalRacePaceSecPerMile: linkedRace?.goalRacePace ?? null,
              goalDistance: linkedRace?.goalDistance ?? null,
              distanceMeters: dm != null ? Number(dm) : null,
              distanceLabel: workout.training_plans?.race_registry?.distanceLabel ?? null,
            },
            planCycleIndex: planCycleIndex ?? workout.planCycleIndex ?? null,
          }).steps;
        }

        if (apiSegs?.length) {
          const tempoGoalBenchmark =
            workout.workoutType === "Tempo"
              ? buildTempoPrescriptionGoalBenchmark({
                  steps: apiSegs,
                  goalRacePaceSecPerMile: racePaceSecondsPerMile,
                })
              : null;
          const segmentRows: Prisma.workout_segmentsCreateManyInput[] =
            apiSegs.map((s) => ({
              id: newEntityId(),
              workoutId,
              stepOrder: s.stepOrder,
              title: s.title,
              durationType: s.durationType,
              durationValue: s.durationValue,
              targets: s.targets as object | undefined,
              repeatCount: s.repeatCount ?? undefined,
              paceTargetEncodingVersion: 2,
              updatedAt: new Date(),
            }));
          await prisma.workout_segments.createMany({ data: segmentRows });
          await prisma.workouts.update({
            where: { id: workoutId },
            data: {
              segmentSnapshotJson: segmentSnapshotDocumentFromApiSegments(
                apiSegs,
                "api_lazy_segments",
                tempoGoalBenchmark
              ),
            },
          });
          const reloaded = await loadWorkout();
          if (!reloaded) {
            return NextResponse.json(
              { error: "Workout not found" },
              { status: 404 }
            );
          }
          workout = reloaded;
        }
      } catch (e) {
        console.warn("GET /api/training/workout/[id] lazy segments skipped", e);
      }
    }

    const shouldEnqueuePrescription =
      Boolean(workout.catalogueWorkoutId) &&
      (workout.workoutType !== "Intervals" && workout.workoutType !== "Tempo") &&
      !(typeof workout.prescriptionNarrative === "string" && workout.prescriptionNarrative.trim());
    if (shouldEnqueuePrescription) {
      void ensureWorkoutPrescriptionNarrative({
        workoutId: workout.id,
        athleteId: scopedAthleteId,
      }).catch((e) => console.warn("ensureWorkoutPrescriptionNarrative:", e));
    }

    const linkedRaceInstance = workout.training_plans?.athlete_race ?? null;
    const goalFinishTimeInstance = linkedRaceInstance?.goalTime?.trim() || null;
    const goalRacePaceSecPerMile = resolveGoalRacePace({
      goalTime: goalFinishTimeInstance,
      dbGoalRacePaceSecPerMile: linkedRaceInstance?.goalRacePace ?? null,
      athleteSnapGoalRacePace: athleteRow?.goalRacePace ?? null,
      distanceMeters:
        workout.training_plans?.race_registry?.distanceMeters != null
          ? Number(workout.training_plans.race_registry.distanceMeters)
          : null,
      distanceLabel: workout.training_plans?.race_registry?.distanceLabel ?? null,
      goalDistance: linkedRaceInstance?.goalDistance ?? null,
    }).goalPaceSecPerMile;

    const tempoGoalBenchmark =
      goalBenchmarkFromSegmentSnapshot(workout.segmentSnapshotJson) ??
      (workout.workoutType === "Tempo" && workout.segments.length > 0
        ? buildTempoPrescriptionGoalBenchmark({
            steps: workout.segments.map((s) => ({
              stepOrder: s.stepOrder,
              title: s.title,
              durationType: s.durationType === "TIME" ? "TIME" : "DISTANCE",
              durationValue: s.durationValue,
              targets: s.targets as WorkoutStep["targets"],
              repeatCount: s.repeatCount ?? undefined,
            })),
            goalRacePaceSecPerMile,
          })
        : null);

    const performanceAnalysis = computeWorkoutPerformanceAnalysis({
      workoutType: workout.workoutType,
      planId: workout.planId,
      plannedWorkoutId: workout.plannedWorkoutId,
      targetPaceSecPerMile: workout.targetPaceSecPerMile,
      targetPaceSecPerMileHigh: workout.targetPaceSecPerMileHigh,
      paceDeltaSecPerMile: workout.paceDeltaSecPerMile,
      actualAvgPaceSecPerMile: workout.actualAvgPaceSecPerMile,
      actualDistanceMeters: workout.actualDistanceMeters,
      actualDurationSeconds: workout.actualDurationSeconds,
      estimatedDistanceInMeters: workout.estimatedDistanceInMeters,
      completedActivityDetailJson: workout.completedActivityDetailJson,
      garminDetailActivityId: workout.garminDetailActivityId,
      garmin_detail_activity: workout.garmin_detail_activity,
      segmentExecutionStatus: workout.segmentExecutionStatus,
      segmentExecutionLapCount: workout.segmentExecutionLapCount,
      segmentExecutionSegmentCount: workout.segmentExecutionSegmentCount,
      segments: workout.segments.map((s) => ({
        id: s.id,
        title: s.title,
        stepOrder: s.stepOrder,
        targets: s.targets,
        paceTargetEncodingVersion: s.paceTargetEncodingVersion,
        actualPaceSecPerMile: s.actualPaceSecPerMile,
        actualDurationSeconds: s.actualDurationSeconds,
        actualDistanceMiles: s.actualDistanceMiles,
        durationValue: s.durationValue,
        repeatCount: s.repeatCount,
        segment_laps: workout.garminDetailActivityId
          ? s.segment_laps.filter((lap) => lap.activityId === workout.garminDetailActivityId)
          : s.segment_laps,
      })),
    });

    const workRepBeatSecPerMile = deriveWorkRepBeatSecPerMile(
      performanceAnalysis.phaseAwareLaps
    );

    const performanceSignals = await loadWorkoutPerformanceSignals({
      athleteId: auth.athlete.id,
      workout: {
        workoutType: workout.workoutType,
        paceSecPerMile: workout.actualAvgPaceSecPerMile,
        paceDeltaSecPerMile: workout.paceDeltaSecPerMile,
        creditedFiveKPaceSecPerMile: workout.creditedFiveKPaceSecPerMile,
        creditedThresholdPaceSecPerMile: workout.creditedThresholdPaceSecPerMile,
        goalRacePaceSecPerMile,
        intervalsCatalogueOffsetSecPerMile:
          firstWorkPaceOffset(workout.workout_catalogue?.workoutBody) ?? null,
        workRepBeatSecPerMile,
      },
    });

    return NextResponse.json({
      workout: {
        ...workout,
        catalogueName: workout.workout_catalogue?.title ?? null,
        paceAnchor: null,
        tempoGoalBenchmark,
        goalRacePaceSecPerMile,
        profileFiveKPace: anchorPaceStr,
      },
      performanceAnalysis,
      performanceSignals,
    });
  } catch (e: unknown) {
    console.error("GET /api/training/workout/[id]", e);
    return NextResponse.json({ error: "Failed to load workout" }, { status: 500 });
  }
}

/**
 * DELETE /api/training/workout/[id]
 * Remove a spawned general run (workout + linked Garmin activity row).
 */
export async function DELETE(request: NextRequest, { params }: Ctx) {
  const auth = await requireAthleteFromBearer(request);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;
  if (!id?.trim()) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  try {
    const { deleteRecordedStandaloneWorkout } = await import(
      "@/lib/training/apply-activity-to-workout"
    );
    const result = await deleteRecordedStandaloneWorkout({
      workoutId: id.trim(),
      athleteId: auth.athlete.id,
    });
    if (!result.deleted) {
      return NextResponse.json(
        { error: result.error ?? "Could not delete workout" },
        { status: result.error === "Workout not found" ? 404 : 400 }
      );
    }
    return NextResponse.json({ success: true, deleted: true });
  } catch (e: unknown) {
    console.error("DELETE /api/training/workout/[id]", e);
    return NextResponse.json({ error: "Failed to delete workout" }, { status: 500 });
  }
}
