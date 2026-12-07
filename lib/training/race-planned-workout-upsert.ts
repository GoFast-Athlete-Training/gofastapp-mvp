/**
 * Materialize / upsert Race planned_workouts from plan schedule stamps (no catalogue).
 */

import type { PlanRaceEventRole, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { PlanScheduleDay } from "@/lib/training/plan-schedule";
import { utcDateOnly } from "@/lib/training/plan-utils";
import { dateKeyFromDate } from "@/lib/calendar-date";

export type RacePlannedUpsertResult = {
  plannedWorkoutId: string;
  status: "created" | "updated" | "unchanged";
};

function utcDayBounds(d: Date): { gte: Date; lte: Date } {
  const x = utcDateOnly(d);
  const gte = new Date(x);
  gte.setUTCHours(0, 0, 0, 0);
  const lte = new Date(x);
  lte.setUTCHours(23, 59, 59, 999);
  return { gte, lte };
}

export function raceStampDataFromScheduleDay(
  day: PlanScheduleDay,
  planTerminalAthleteRaceId: string | null | undefined
): {
  athleteRaceId: string | null;
  raceRegistryId: string | null;
  planRaceEventRole: PlanRaceEventRole | null;
  raceName: string | null;
} {
  let athleteRaceId = day.athleteRaceId?.trim() || null;
  let raceRegistryId = day.raceRegistryId?.trim() || null;
  let planRaceEventRole: PlanRaceEventRole | null =
    day.planRaceEventRole === "PRIMARY" || day.planRaceEventRole === "SECONDARY"
      ? day.planRaceEventRole
      : null;
  const raceName = day.raceName?.trim() || null;

  if (
    planTerminalAthleteRaceId &&
    athleteRaceId == null &&
    planRaceEventRole !== "SECONDARY" &&
    day.workoutType === "Race"
  ) {
    athleteRaceId = planTerminalAthleteRaceId;
    planRaceEventRole = planRaceEventRole ?? "PRIMARY";
  }

  return { athleteRaceId, raceRegistryId, planRaceEventRole, raceName };
}

export async function ensureRacePlannedWorkoutFromScheduleDay(params: {
  athleteId: string;
  planId: string;
  day: PlanScheduleDay;
  title?: string;
  planTerminalAthleteRaceId?: string | null;
  legacyRacePlanId?: string | null;
}): Promise<RacePlannedUpsertResult> {
  if (params.day.workoutType !== "Race") {
    throw new Error("ensureRacePlannedWorkoutFromScheduleDay requires workoutType Race");
  }

  const title = params.title?.trim() || params.day.title;
  const planDay = dateKeyFromDate(params.day.date);
  const stamps = raceStampDataFromScheduleDay(
    params.day,
    params.planTerminalAthleteRaceId
  );
  const { gte, lte } = utcDayBounds(params.day.date);

  const existing = await prisma.planned_workouts.findFirst({
    where: {
      planId: params.planId,
      athleteId: params.athleteId,
      date: { gte, lte },
    },
    select: {
      id: true,
      title: true,
      athleteRaceId: true,
      raceRegistryId: true,
      planRaceEventRole: true,
      raceName: true,
      legacyRacePlanId: true,
    },
  });

  const data: Prisma.planned_workoutsUncheckedUpdateInput = {
    title,
    workoutType: "Race",
    catalogueWorkoutId: null,
    estimatedDistanceInMeters: params.day.estimatedDistanceInMeters,
    weekNumber: params.day.weekNumber,
    dayAssigned: params.day.dayAssigned,
    nOffset: params.day.nOffset,
    planCycleIndex: params.day.planCycleIndex,
    planDay,
    athleteRaceId: stamps.athleteRaceId,
    raceRegistryId: stamps.raceRegistryId,
    planRaceEventRole: stamps.planRaceEventRole,
    raceName: stamps.raceName,
    updatedAt: new Date(),
    ...(params.legacyRacePlanId ? { legacyRacePlanId: params.legacyRacePlanId } : {}),
  };

  if (!existing) {
    const pw = await prisma.planned_workouts.create({
      data: {
        ...data,
        athleteId: params.athleteId,
        planId: params.planId,
        date: params.day.date,
      } as Prisma.planned_workoutsUncheckedCreateInput,
    });
    return { plannedWorkoutId: pw.id, status: "created" };
  }

  const unchanged =
    existing.title === title &&
    existing.athleteRaceId === stamps.athleteRaceId &&
    existing.raceRegistryId === stamps.raceRegistryId &&
    existing.planRaceEventRole === stamps.planRaceEventRole &&
    (existing.raceName ?? null) === (stamps.raceName ?? null);

  if (unchanged) {
    return { plannedWorkoutId: existing.id, status: "unchanged" };
  }

  await prisma.planned_workouts.update({
    where: { id: existing.id },
    data,
  });
  return { plannedWorkoutId: existing.id, status: "updated" };
}