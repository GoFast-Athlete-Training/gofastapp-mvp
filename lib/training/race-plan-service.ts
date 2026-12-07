import { prisma } from "@/lib/prisma";
import {
  normalizeRacePlanDocument,
  validateRacePlanDocument,
} from "@/lib/races/race-plan-builder";
import { EMPTY_RACE_PLAN, type RacePlanDocument } from "@/lib/races/race-plan-types";
import {
  calendarDayWritePair,
  normalizeDateKeyInput,
  resolveRaceDayKey,
} from "@/lib/plan-calendar-day";
import { getPlannedRacePlanForAthleteRace } from "@/lib/training/planned-race-plan-read";
import { persistRacePlanDocumentToPlannedWorkout } from "@/lib/training/persist-race-plan-to-planned";

export class RacePlanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RacePlanError";
  }
}

function parseRaceDayAndAnchor(raw: Date | string, fallback?: { raceDate: Date; raceDay?: string | null }) {
  const key =
    raw instanceof Date
      ? resolveRaceDayKey({ raceDate: raw, raceDay: null })
      : normalizeDateKeyInput(String(raw)) ??
        (fallback ? resolveRaceDayKey(fallback) : null);
  if (!key) throw new RacePlanError("Invalid race date");
  return { raceDay: key, raceDate: calendarDayWritePair(key).anchor };
}

export async function getRacePlanForAthleteRace(params: {
  athleteId: string;
  athleteRaceId: string;
  planId?: string | null;
}): Promise<{
  racePlanId: string | null;
  plannedWorkoutId: string | null;
  title: string | null;
  planJson: RacePlanDocument;
  pushedAt: Date | null;
  planId: string | null;
}> {
  const planned = await getPlannedRacePlanForAthleteRace(params);
  if (planned?.plannedWorkoutId && planned.planJson.blocks.length > 0) {
    return {
      racePlanId: planned.plannedWorkoutId,
      plannedWorkoutId: planned.plannedWorkoutId,
      title: planned.title,
      planJson: planned.planJson,
      pushedAt: planned.pushedAt,
      planId: planned.planId,
    };
  }

  const row = await prisma.race_plans.findFirst({
    where: { athleteId: params.athleteId, athleteRaceId: params.athleteRaceId },
    select: { id: true, title: true, planJson: true, pushedAt: true, planId: true },
  });
  if (!row) {
    return {
      racePlanId: planned?.plannedWorkoutId ?? null,
      plannedWorkoutId: planned?.plannedWorkoutId ?? null,
      title: planned?.title ?? null,
      planJson: planned?.planJson ?? { ...EMPTY_RACE_PLAN },
      pushedAt: planned?.pushedAt ?? null,
      planId: planned?.planId ?? null,
    };
  }
  return {
    racePlanId: row.id,
    plannedWorkoutId: planned?.plannedWorkoutId ?? null,
    title: row.title?.trim() || null,
    planJson: normalizeRacePlanDocument(row.planJson),
    pushedAt: row.pushedAt,
    planId: row.planId,
  };
}

export async function upsertRacePlan(params: {
  athleteId: string;
  athleteRaceId: string;
  planId?: string | null;
  title: string;
  raceDate: Date | string;
  planJson: RacePlanDocument;
}): Promise<{ racePlanId: string; plannedWorkoutId: string; planId: string }> {
  const title = params.title?.trim();
  if (!title) throw new RacePlanError("Title is required");

  const athleteRace = await prisma.athlete_races.findFirst({
    where: { id: params.athleteRaceId, athleteId: params.athleteId },
    select: { id: true, raceDate: true, raceDay: true },
  });
  if (!athleteRace) throw new RacePlanError("Race signup not found");

  const doc = normalizeRacePlanDocument(params.planJson);
  validateRacePlanDocument(doc);

  parseRaceDayAndAnchor(params.raceDate ?? athleteRace.raceDate, athleteRace);
  const planId = params.planId?.trim() || null;

  const { plannedWorkoutId, planId: resolvedPlanId } =
    await persistRacePlanDocumentToPlannedWorkout({
      athleteId: params.athleteId,
      athleteRaceId: params.athleteRaceId,
      planId,
      title,
      planJson: doc,
    });

  return { racePlanId: plannedWorkoutId, plannedWorkoutId, planId: resolvedPlanId };
}
