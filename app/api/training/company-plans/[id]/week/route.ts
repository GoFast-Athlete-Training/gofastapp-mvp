export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";
import { loadPlanWeekPerformance } from "@/lib/training/plan-week-performance";
import {
  currentTrainingWeekNumber,
  effectiveTrainingWeekCount,
} from "@/lib/training/plan-utils";
import { metersToMiles } from "@/lib/pace-utils";
import { resolvePlanScheduleFromPlanRow } from "@/lib/training/plan-schedule-phase-persist";
import { resolvePlanTerminalRaceDisplay } from "@/lib/training/plan-race-snapshots";
import { goalAthleteRaceSelect } from "@/lib/goal-race-display";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/training/company-plans/[id]/week?weekNumber=
 * Staff week execution rollup — stamps, weekPerformance, weekDays.
 */
export async function GET(request: NextRequest, { params }: Params) {
  const authErr = await assertStaffBearerAuth(request);
  if (authErr) return authErr;

  const { id } = await params;
  const weekParam = new URL(request.url).searchParams.get("weekNumber");

  const plan = await prisma.training_plans.findUnique({
    where: { id },
    select: {
      id: true,
      athleteId: true,
      startDate: true,
      totalWeeks: true,
      planSchedule: true,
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

  if (!plan) {
    return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  }

  const terminal = resolvePlanTerminalRaceDisplay(plan);
  const raceDate = terminal?.raceDate ?? plan.race_registry?.raceDate ?? null;
  const raceName = terminal?.name ?? plan.race_registry?.name ?? null;
  const raceDistanceMiles =
    terminal?.distanceMeters != null && Number.isFinite(Number(terminal.distanceMeters))
      ? metersToMiles(Number(terminal.distanceMeters))
      : plan.race_registry?.distanceMeters != null &&
          Number.isFinite(Number(plan.race_registry.distanceMeters))
        ? metersToMiles(Number(plan.race_registry.distanceMeters))
        : null;

  const effectiveWeeks = effectiveTrainingWeekCount(
    plan.startDate,
    plan.totalWeeks,
    raceDate,
  );
  const currentWeekNumber = currentTrainingWeekNumber(plan.startDate, effectiveWeeks);

  let weekNumber = currentWeekNumber;
  if (weekParam != null && weekParam !== "") {
    const parsed = parseInt(weekParam, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      return NextResponse.json({ success: false, error: "Invalid weekNumber" }, { status: 400 });
    }
    if (parsed > effectiveWeeks) {
      return NextResponse.json(
        { success: false, error: `weekNumber must be <= ${effectiveWeeks}` },
        { status: 400 },
      );
    }
    weekNumber = parsed;
  }

  const planSchedule = resolvePlanScheduleFromPlanRow(plan);

  try {
    const bundle = await loadPlanWeekPerformance({
      planId: plan.id,
      athleteId: plan.athleteId,
      planStartDate: plan.startDate,
      planSchedule,
      weekNumber,
      storedTotalWeeks: plan.totalWeeks,
      raceDate,
      raceName,
      raceDistanceMiles,
    });

    /** Hub parity: same top-level keys as GET /api/training/plan/week */
    return NextResponse.json({
      weekNumber,
      days: bundle.days,
      weekPerformance: bundle.weekPerformance,
      success: true,
      currentWeekNumber,
      effectiveWeeks,
      weekDays: bundle.weekDays,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Failed to load week";
    console.error("GET company-plans week", e);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}