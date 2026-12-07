/**
 * Resolve (find-or-create) today's plan workout in `workouts` before Garmin auto-push.
 * Same logic as GET /api/training/workout/day — cron must materialize first.
 */

import { TrainingPlanLifecycle } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { planScheduleDayForDateKey } from "./plan-schedule";
import { planRaceScheduleContextFromPlan } from "./plan-race-schedule-context";
import { ymdFromDate } from "./plan-utils";
import { materializeWorkoutForPlanDay } from "./workout-materializer";

export type MaterializeTodayPlanResult =
  | { status: "materialized"; plannedWorkoutId: string; workoutId: string }
  | { status: "no_session_today" }
  | { status: "race_day_skip" }
  | { status: "no_active_plan" }
  | { status: "error"; message: string };

/**
 * Find-or-create the active plan's workout row for the given UTC calendar day (default: today).
 */
export async function materializeTodayPlanWorkoutForAthlete(
  athleteId: string,
  dateYmd?: string
): Promise<MaterializeTodayPlanResult> {
  const dateParam = dateYmd?.trim() || ymdFromDate(new Date());

  const plan = await prisma.training_plans.findFirst({
    where: {
      athleteId,
      lifecycleStatus: TrainingPlanLifecycle.ACTIVE,
    },
    orderBy: { updatedAt: "desc" },
    include: {
      athlete_race: {
        select: {
          raceDate: true,
          name: true,
          distanceMeters: true,
          distanceLabel: true,
        },
      },
      race_registry: {
        select: {
          raceDate: true,
          name: true,
          distanceMeters: true,
        },
      },
    },
  });

  if (!plan) {
    return { status: "no_active_plan" };
  }

  const rawSchedule = plan.planSchedule;
  if (!Array.isArray(rawSchedule) || rawSchedule.length === 0) {
    return { status: "no_active_plan" };
  }

  const raceCtx = planRaceScheduleContextFromPlan(plan);

  const scheduled = planScheduleDayForDateKey({
    planStartDate: plan.startDate,
    planSchedule: rawSchedule,
    raceDate: raceCtx.raceDate,
    raceName: raceCtx.raceName,
    raceDistanceMiles: raceCtx.raceDistanceMiles,
    dateKey: dateParam,
    maxWeekNumber: plan.totalWeeks,
    catalogueTitleById: {},
  });

  if (!scheduled) {
    return { status: "no_session_today" };
  }

  if (scheduled.workoutType === "Race") {
    const { ensureRacePlannedWorkoutFromScheduleDay } = await import(
      "@/lib/training/race-planned-workout-upsert"
    );
    try {
      const raceUpsert = await ensureRacePlannedWorkoutFromScheduleDay({
        athleteId,
        planId: plan.id,
        day: scheduled,
        planTerminalAthleteRaceId: plan.athleteRaceId,
      });
      return {
        status: "materialized",
        plannedWorkoutId: raceUpsert.plannedWorkoutId,
        workoutId: raceUpsert.plannedWorkoutId,
      };
    } catch (e) {
      const message = e instanceof Error ? e.message : "race planned upsert failed";
      return { status: "error", message };
    }
  }

  try {
    const result = await materializeWorkoutForPlanDay({
      planId: plan.id,
      athleteId,
      dateParam,
    });
    return {
      status: "materialized",
      plannedWorkoutId: result.plannedWorkoutId,
      workoutId: result.plannedWorkoutId,
    };
  } catch (e) {
    const message = e instanceof Error ? e.message : "materialize failed";
    return { status: "error", message };
  }
}
