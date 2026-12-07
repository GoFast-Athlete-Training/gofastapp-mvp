import type { PlanRaceEventRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatPaceMiString } from "@/lib/races/race-plan-pace-imprint";
import { EMPTY_RACE_PLAN, type RacePlanBlock, type RacePlanDocument } from "@/lib/races/race-plan-types";
import { resolveRacePlanPlannedContext } from "@/lib/training/persist-race-plan-to-planned";
import { utcDateOnly } from "@/lib/training/plan-utils";

function segmentsToRacePlanDocument(
  title: string | null,
  segments: Array<{
    title: string;
    durationType: string;
    durationValue: number;
    targets: unknown;
  }>
): RacePlanDocument {
  let mileCursor = 0;
  const blocks: RacePlanBlock[] = [];
  for (const seg of segments) {
    if (seg.durationType !== "DISTANCE") continue;
    const miles = seg.durationValue;
    if (!Number.isFinite(miles) || miles <= 0) continue;
    const mileStart = mileCursor;
    const mileEnd = mileCursor + miles;
    mileCursor = mileEnd;

    let paceLow = "";
    let paceHigh = "";
    const targets = Array.isArray(seg.targets) ? seg.targets : [];
    const pace = targets.find(
      (t) => t && typeof t === "object" && (t as { type?: string }).type === "PACE"
    ) as { valueLow?: number; valueHigh?: number } | undefined;
    if (pace?.valueLow != null && pace?.valueHigh != null) {
      paceLow = formatPaceMiString(pace.valueLow);
      paceHigh = formatPaceMiString(pace.valueHigh);
    }

    blocks.push({
      mileStart,
      mileEnd,
      paceLow,
      paceHigh,
      effort: "",
      instruction: seg.title,
      cue: seg.title,
    });
  }

  return {
    goal: title?.trim() || "",
    primaryRule: "",
    blocks,
  };
}

export async function getPlannedRacePlanForAthleteRace(params: {
  athleteId: string;
  athleteRaceId: string;
  planId?: string | null;
}): Promise<{
  plannedWorkoutId: string | null;
  title: string | null;
  planJson: RacePlanDocument;
  pushedAt: Date | null;
  planId: string | null;
} | null> {
  let planId: string;
  let dateParam: string;
  try {
    ({ planId, dateParam } = await resolveRacePlanPlannedContext(params));
  } catch {
    return null;
  }

  const anchor = new Date(`${dateParam}T12:00:00.000Z`);
  const x = utcDateOnly(anchor);
  const gte = new Date(x);
  gte.setUTCHours(0, 0, 0, 0);
  const lte = new Date(x);
  lte.setUTCHours(23, 59, 59, 999);

  const row = await prisma.planned_workouts.findFirst({
    where: {
      athleteId: params.athleteId,
      planId,
      athleteRaceId: params.athleteRaceId,
      workoutType: "Race",
      date: { gte, lte },
    },
    include: {
      segments: { orderBy: { stepOrder: "asc" } },
    },
  });

  if (!row) {
    const fallback = await prisma.planned_workouts.findFirst({
      where: {
        athleteId: params.athleteId,
        planId,
        workoutType: "Race",
        date: { gte, lte },
        OR: [
          { planRaceEventRole: "PRIMARY" as PlanRaceEventRole },
          { athleteRaceId: params.athleteRaceId },
        ],
      },
      include: {
        segments: { orderBy: { stepOrder: "asc" } },
      },
    });
    if (!fallback) return null;
    return {
      plannedWorkoutId: fallback.id,
      title: fallback.title,
      planJson:
        fallback.segments.length > 0
          ? segmentsToRacePlanDocument(fallback.title, fallback.segments)
          : { ...EMPTY_RACE_PLAN },
      pushedAt: fallback.workoutPushed ? fallback.updatedAt : null,
      planId,
    };
  }

  return {
    plannedWorkoutId: row.id,
    title: row.title,
    planJson:
      row.segments.length > 0
        ? segmentsToRacePlanDocument(row.title, row.segments)
        : { ...EMPTY_RACE_PLAN },
    pushedAt: row.workoutPushed ? row.updatedAt : null,
    planId,
  };
}