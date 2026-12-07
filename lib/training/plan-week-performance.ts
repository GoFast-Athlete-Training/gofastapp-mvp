/**
 * Shared week cards + performance rollup (athlete Performance tab + staff company-plan week).
 */

import { prisma } from "@/lib/prisma";
import { buildPlanWeekCards, type PlanDayCard } from "@/lib/training/plan-week-cards";
import { deriveSessionStatus, sessionStatusLabel } from "@/lib/training/session-status";
import { loadWeekPerformanceSnapshot } from "@/lib/training/week-performance-metrics";
import type { WeekPerformanceSnapshot } from "@/lib/training/week-performance-types";

export type PerformanceWeekDay = {
  workoutId: string | null;
  plannedWorkoutId: string | null;
  dateKey: string;
  title: string;
  workoutType: string;
  status: string;
  statusLabel: string;
  paceDeltaSecPerMile: number | null;
  garminDetailActivityId: string | null;
  workoutCompleted: boolean;
  actualDistanceMeters: number | null;
  actualAvgPaceSecPerMile: number | null;
};

export type PlanWeekPerformanceResult = {
  days: PlanDayCard[];
  weekPerformance: WeekPerformanceSnapshot;
  weekDays: PerformanceWeekDay[];
};

export async function loadPlanWeekPerformance(params: {
  planId: string;
  athleteId: string;
  planStartDate: Date;
  planSchedule: unknown;
  weekNumber: number;
  storedTotalWeeks: number;
  raceDate: Date | null;
  raceName: string | null;
  raceDistanceMiles: number | null;
}): Promise<PlanWeekPerformanceResult> {
  const [weekPerformance, cards] = await Promise.all([
    loadWeekPerformanceSnapshot({
      planId: params.planId,
      athleteId: params.athleteId,
      planStartDate: params.planStartDate,
      weekNumber: params.weekNumber,
      storedTotalWeeks: params.storedTotalWeeks,
      raceDate: params.raceDate,
    }),
    buildPlanWeekCards({
      planId: params.planId,
      athleteId: params.athleteId,
      planStartDate: params.planStartDate,
      planSchedule: params.planSchedule,
      weekNumber: params.weekNumber,
      storedTotalWeeks: params.storedTotalWeeks,
      raceDate: params.raceDate,
      raceName: params.raceName,
      raceDistanceMiles: params.raceDistanceMiles,
    }),
  ]);

  const workoutIds = cards.map((c) => c.workoutId).filter((id): id is string => id != null);

  const paceDeltaByWorkoutId = new Map<string, number | null>();
  if (workoutIds.length > 0) {
    const instances = await prisma.workouts.findMany({
      where: { id: { in: workoutIds }, athleteId: params.athleteId },
      select: { id: true, paceDeltaSecPerMile: true },
    });
    for (const w of instances) {
      paceDeltaByWorkoutId.set(w.id, w.paceDeltaSecPerMile);
    }
  }

  const weekDays: PerformanceWeekDay[] = cards
    .filter((c) => c.workoutType !== "Rest" && c.title !== "Rest")
    .map((c) => {
      const status = deriveSessionStatus({
        dateKey: c.dateKey,
        actualDistanceMeters: c.actualDistanceMeters,
        actualDurationSeconds: c.actualDurationSeconds,
        skippedAt: c.skippedAt,
        workoutType: c.workoutType,
        title: c.title,
      });
      return {
        workoutId: c.workoutId,
        plannedWorkoutId: c.plannedWorkoutId,
        dateKey: c.dateKey,
        title: c.title,
        workoutType: c.workoutType,
        status,
        statusLabel: sessionStatusLabel(status),
        paceDeltaSecPerMile:
          c.workoutId != null ? (paceDeltaByWorkoutId.get(c.workoutId) ?? null) : null,
        garminDetailActivityId: c.garminDetailActivityId,
        workoutCompleted: c.workoutCompleted,
        actualDistanceMeters: c.actualDistanceMeters,
        actualAvgPaceSecPerMile: c.actualAvgPaceSecPerMile,
      };
    });

  return { days: cards, weekPerformance, weekDays };
}