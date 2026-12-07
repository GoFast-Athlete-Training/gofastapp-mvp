/**
 * Performance tab rollup — active plan week snapshot + Where you stand.
 */

import { TrainingPlanLifecycle } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { metersToMiles } from "@/lib/pace-utils";
import {
  currentTrainingWeekNumber,
  effectiveTrainingWeekCount,
} from "@/lib/training/plan-utils";
import {
  loadPlanWeekPerformance,
  type PerformanceWeekDay,
} from "@/lib/training/plan-week-performance";
import type { WeekPerformanceSnapshot } from "@/lib/training/week-performance-types";
import {
  loadWhereYouStandSnapshot,
  type WhereYouStandSnapshot,
} from "@/lib/training/where-you-stand";
import { resolvePlanTerminalRaceDisplay } from "@/lib/training/plan-race-snapshots";
import { goalAthleteRaceSelect } from "@/lib/goal-race-display";
import { ensureRetiredActivePlansForPastRaces } from "@/lib/training/plan-lifecycle";
import { isInRaceCloseOutWindow } from "@/lib/training/race-plan-closeout";
import { WEEKLY_RECAP_PREFIX } from "@/lib/training/weekly-pace-service";

export type { PerformanceWeekDay } from "@/lib/training/plan-week-performance";

export type PerformanceSummary = {
  planId: string | null;
  planName: string | null;
  weekNumber: number | null;
  weekPerformance: WeekPerformanceSnapshot | null;
  weekDays: PerformanceWeekDay[];
  whereYouStand: WhereYouStandSnapshot | null;
  /** @deprecated Use whereYouStand.fiveK */
  currentFiveKPace: string | null;
  /** Active plan is in post-race close-out — skip current-week missed rollup. */
  inRaceCloseOut: boolean;
  /** Unread end-of-week recap notification for the current plan week. */
  pendingWeeklyRecap: boolean;
};

export async function loadPerformanceSummary(
  athleteId: string
): Promise<PerformanceSummary> {
  await ensureRetiredActivePlansForPastRaces(athleteId);

  const athlete = await prisma.athlete.findUnique({
    where: { id: athleteId },
    select: { fiveKPace: true },
  });

  const activePlan = await prisma.training_plans.findFirst({
    where: { athleteId, lifecycleStatus: TrainingPlanLifecycle.ACTIVE },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      name: true,
      startDate: true,
      totalWeeks: true,
      planSchedule: true,
      goalRaceTime: true,
      race_registry: {
        select: {
          id: true,
          raceDate: true,
          name: true,
          distanceMeters: true,
          distanceLabel: true,
        },
      },
      athlete_race: { select: goalAthleteRaceSelect },
    },
  });

  let weekPerformance: WeekPerformanceSnapshot | null = null;
  let weekNumber: number | null = null;
  let weekDays: PerformanceWeekDay[] = [];
  let whereYouStand: WhereYouStandSnapshot | null = null;
  let inRaceCloseOut = false;
  let pendingWeeklyRecap = false;

  if (activePlan) {
    const terminal = resolvePlanTerminalRaceDisplay(activePlan);
    const raceDate = terminal?.raceDate ?? activePlan.race_registry?.raceDate ?? null;
    inRaceCloseOut = isInRaceCloseOutWindow(raceDate);
    const raceName = terminal?.name ?? activePlan.race_registry?.name ?? null;
    const raceDistanceMiles =
      terminal?.distanceMeters != null && Number.isFinite(Number(terminal.distanceMeters))
        ? metersToMiles(Number(terminal.distanceMeters))
        : activePlan.race_registry?.distanceMeters != null &&
            Number.isFinite(Number(activePlan.race_registry.distanceMeters))
          ? metersToMiles(Number(activePlan.race_registry.distanceMeters))
          : null;

    if (!inRaceCloseOut) {
    const effectiveWeeks = effectiveTrainingWeekCount(
      activePlan.startDate,
      activePlan.totalWeeks,
      raceDate
    );
    weekNumber = currentTrainingWeekNumber(activePlan.startDate, effectiveWeeks);

    const [weekBundle, stand] = await Promise.all([
      loadPlanWeekPerformance({
        planId: activePlan.id,
        athleteId,
        planStartDate: activePlan.startDate,
        planSchedule: activePlan.planSchedule,
        weekNumber,
        storedTotalWeeks: activePlan.totalWeeks,
        raceDate,
        raceName,
        raceDistanceMiles,
      }),
      loadWhereYouStandSnapshot({
        athleteId,
        planId: activePlan.id,
        planStartDate: activePlan.startDate,
        weekNumber,
        storedTotalWeeks: activePlan.totalWeeks,
        raceDate,
        raceDistanceMiles,
        raceName,
        goalRaceTime: activePlan.goalRaceTime,
      }),
    ]);

    weekPerformance = weekBundle.weekPerformance;
    whereYouStand = stand;
    weekDays = weekBundle.weekDays;

    const recapRow = await prisma.pace_adjustment_log.findFirst({
      where: {
        athleteId,
        planId: activePlan.id,
        weekNumber,
        seenAt: null,
        summaryMessage: { startsWith: WEEKLY_RECAP_PREFIX },
      },
      select: { id: true },
    });
    pendingWeeklyRecap = recapRow != null;
    }
  }

  return {
    planId: activePlan?.id ?? null,
    planName: activePlan?.name ?? null,
    weekNumber,
    weekPerformance,
    weekDays,
    whereYouStand,
    currentFiveKPace: athlete?.fiveKPace ?? null,
    inRaceCloseOut,
    pendingWeeklyRecap,
  };
}
