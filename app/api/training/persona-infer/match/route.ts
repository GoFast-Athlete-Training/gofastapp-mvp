export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAthleteFromBearer } from "@/lib/training/require-athlete";
import { runPersonaPresetMatch } from "@/lib/training/persona-infer/run-persona-preset-match";
import { metersToMiles } from "@/lib/pace-utils";

/**
 * POST /api/training/persona-infer/match
 * Derive scores from Athlete + optional plan context; run matcher (does not change preset pick).
 */
export async function POST(request: NextRequest) {
  const auth = await requireAthleteFromBearer(request);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { athlete } = auth;

  const body = (await request.json().catch(() => ({}))) as {
    trainingPlanId?: string;
    presetId?: string;
    targetDistanceLabel?: string;
    trainingHistoryUtterance?: string;
    racingForFun?: boolean;
  };

  let weeklyTarget: number | null = null;
  let goalRaceTime: string | null = null;
  let goalRacePaceDisplay: string | null = null;
  let goalDistanceMiles: number | null = null;
  let longRun = athlete.longRunCapabilityMiles;
  let weekly = athlete.weeklyMileage;

  if (body.trainingPlanId?.trim()) {
    const plan = await prisma.training_plans.findFirst({
      where: { id: body.trainingPlanId.trim(), athleteId: athlete.id },
      select: {
        weeklyMileageTarget: true,
        goalRaceTime: true,
        goalRacePace: true,
        currentWeeklyMileage: true,
        athlete_race: { select: { distanceMeters: true, goalTime: true } },
      },
    });
    if (plan) {
      weeklyTarget = plan.weeklyMileageTarget;
      goalRaceTime = plan.goalRaceTime;
      goalRacePaceDisplay = plan.goalRacePace;
      if (plan.currentWeeklyMileage != null) weekly = plan.currentWeeklyMileage;
      const meters = plan.athlete_race?.distanceMeters;
      if (meters != null && Number.isFinite(Number(meters))) {
        goalDistanceMiles = metersToMiles(Math.round(Number(meters)));
      }
      if (!goalRaceTime && plan.athlete_race?.goalTime) {
        goalRaceTime = plan.athlete_race.goalTime;
      }
    }
  }

  const match = await runPersonaPresetMatch({
    athleteId: athlete.id,
    deriveInput: {
      weeklyMileage: weekly,
      longRunCapabilityMiles: longRun,
      avgWeeklyMilesSnapshot: athlete.avgWeeklyMilesSnapshot,
      fiveKPace: athlete.fiveKPace,
      yearsRunning: athlete.yearsRunning,
      marathonsCompleted: athlete.marathonsCompleted,
      halfMarathonsCompleted: athlete.halfMarathonsCompleted,
      ultrasCompleted: athlete.ultrasCompleted,
      trainingHistoryUtterance: body.trainingHistoryUtterance,
      weeklyMileageTarget: weeklyTarget,
      goalRaceTime,
      goalRacePaceDisplay,
      goalDistanceMiles,
      racingForFun: body.racingForFun,
    },
    targetDistanceLabel: body.targetDistanceLabel ?? null,
    presetId: body.presetId?.trim() || null,
    persistScores: true,
  });

  return NextResponse.json({ success: true, match });
}