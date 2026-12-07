/**
 * Ensure every Race day on a plan schedule has a planned_workouts prescribe row.
 */

import { TrainingPlanLifecycle } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { loadCatalogueTitleByIdFromPlanSchedule } from "@/lib/training/catalogue-title-map";
import { expandWeekSchedule } from "@/lib/training/plan-schedule";
import { planRaceScheduleContextFromPlan } from "@/lib/training/plan-race-schedule-context";
import { ensureRacePlannedWorkoutFromScheduleDay } from "@/lib/training/race-planned-workout-upsert";

export type MaterializePlanRaceDaysResult = {
  created: number;
  updated: number;
  unchanged: number;
  errors: string[];
};

export async function materializePlanRaceDaysForAthlete(params: {
  athleteId: string;
  planId?: string;
  /** Only materialize race days on or after this civil key (inclusive). */
  fromDateKey?: string;
}): Promise<MaterializePlanRaceDaysResult> {
  const plan = await prisma.training_plans.findFirst({
    where: params.planId
      ? { id: params.planId, athleteId: params.athleteId }
      : {
          athleteId: params.athleteId,
          lifecycleStatus: TrainingPlanLifecycle.ACTIVE,
        },
    orderBy: { updatedAt: "desc" },
    include: {
      athlete_race: {
        select: {
          id: true,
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

  const empty: MaterializePlanRaceDaysResult = {
    created: 0,
    updated: 0,
    unchanged: 0,
    errors: [],
  };

  if (!plan || !Array.isArray(plan.planSchedule) || plan.planSchedule.length === 0) {
    return empty;
  }

  const raceCtx = planRaceScheduleContextFromPlan(plan);
  const catalogueTitleById = await loadCatalogueTitleByIdFromPlanSchedule(plan.planSchedule);
  const totalWeeks = Math.max(1, plan.totalWeeks ?? plan.planSchedule.length);

  let created = 0;
  let updated = 0;
  let unchanged = 0;
  const errors: string[] = [];

  for (let weekNumber = 1; weekNumber <= totalWeeks; weekNumber++) {
    const days = expandWeekSchedule({
      planStartDate: plan.startDate,
      planSchedule: plan.planSchedule,
      weekNumber,
      raceDate: raceCtx.raceDate,
      raceName: raceCtx.raceName,
      raceDistanceMiles: raceCtx.raceDistanceMiles,
      totalWeeks,
      catalogueTitleById,
    });

    for (const day of days) {
      if (day.workoutType !== "Race") continue;
      if (params.fromDateKey && day.dateKey < params.fromDateKey) continue;

      try {
        const result = await ensureRacePlannedWorkoutFromScheduleDay({
          athleteId: params.athleteId,
          planId: plan.id,
          day,
          planTerminalAthleteRaceId: plan.athleteRaceId,
        });
        if (result.status === "created") created++;
        else if (result.status === "updated") updated++;
        else unchanged++;
      } catch (e) {
        errors.push(`${day.dateKey}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  return { created, updated, unchanged, errors };
}