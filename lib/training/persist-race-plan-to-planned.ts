/**
 * Save athlete race pacing onto the plan-linked Race planned_workouts row (product SOT).
 */

import { TrainingPlanLifecycle } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { RacePlanDocument } from "@/lib/races/race-plan-types";
import { racePlanDocumentToWorkoutSteps } from "@/lib/races/race-plan-document-to-segments";
import { upsertRaceDayPlannedWorkout, RaceDayPlanError } from "@/lib/training/save-race-day-planned-workout";
import { resolveRaceDayKey } from "@/lib/plan-calendar-day";

export class PersistRacePlanToPlannedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PersistRacePlanToPlannedError";
  }
}

export async function resolveRacePlanPlannedContext(params: {
  athleteId: string;
  athleteRaceId: string;
  planId?: string | null;
}): Promise<{ planId: string; dateParam: string }> {
  const athleteRace = await prisma.athlete_races.findFirst({
    where: { id: params.athleteRaceId, athleteId: params.athleteId },
    select: { raceDay: true, raceDate: true },
  });
  if (!athleteRace) {
    throw new PersistRacePlanToPlannedError("Race signup not found");
  }

  const dateParam =
    athleteRace.raceDay?.trim() ||
    resolveRaceDayKey({ raceDate: athleteRace.raceDate, raceDay: null });
  if (!dateParam) {
    throw new PersistRacePlanToPlannedError("Race day is not set on this signup");
  }

  let planId = params.planId?.trim() || null;
  if (!planId) {
    const plan = await prisma.training_plans.findFirst({
      where: {
        athleteId: params.athleteId,
        athleteRaceId: params.athleteRaceId,
        lifecycleStatus: TrainingPlanLifecycle.ACTIVE,
      },
      orderBy: { updatedAt: "desc" },
      select: { id: true },
    });
    planId = plan?.id ?? null;
  }

  if (!planId) {
    const linked = await prisma.training_plans.findFirst({
      where: { athleteId: params.athleteId, athleteRaceId: params.athleteRaceId },
      orderBy: { updatedAt: "desc" },
      select: { id: true },
    });
    planId = linked?.id ?? null;
  }

  if (!planId) {
    throw new PersistRacePlanToPlannedError(
      "Link an active training plan to this race before saving race pacing."
    );
  }

  return { planId, dateParam };
}

export async function persistRacePlanDocumentToPlannedWorkout(params: {
  athleteId: string;
  athleteRaceId: string;
  planId?: string | null;
  title: string;
  planJson: RacePlanDocument;
}): Promise<{ plannedWorkoutId: string; planId: string; dateParam: string }> {
  const { planId, dateParam } = await resolveRacePlanPlannedContext({
    athleteId: params.athleteId,
    athleteRaceId: params.athleteRaceId,
    planId: params.planId,
  });

  const steps = racePlanDocumentToWorkoutSteps(params.planJson);
  if (steps.length === 0) {
    throw new PersistRacePlanToPlannedError("Save at least one race block first.");
  }

  try {
    const { plannedWorkoutId } = await upsertRaceDayPlannedWorkout({
      athleteId: params.athleteId,
      planId,
      dateParam,
      title: params.title,
      segments: steps,
    });
    return { plannedWorkoutId, planId, dateParam };
  } catch (e) {
    if (e instanceof RaceDayPlanError) {
      throw new PersistRacePlanToPlannedError(e.message);
    }
    throw e;
  }
}