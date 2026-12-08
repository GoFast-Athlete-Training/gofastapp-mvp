/**
 * Smoke staff week + execution loaders (same paths as GET company-plans week/execution).
 * Run: npx tsx scripts/smoke-staff-execution-api.ts
 */

import { prisma } from "../lib/prisma";
import { loadPlanWeekPerformance } from "../lib/training/plan-week-performance";
import { loadWorkoutForAnalysis } from "../lib/training/load-workout-analysis";
import { toStaffWorkoutExecutionSummary } from "../lib/training/staff-workout-execution-summary";
import { resolvePlanScheduleFromPlanRow } from "../lib/training/plan-schedule-phase-persist";
import { resolvePlanTerminalRaceDisplay } from "../lib/training/plan-race-snapshots";
import { metersToMiles } from "../lib/pace-utils";
import { goalAthleteRaceSelect } from "../lib/goal-race-display";

async function main() {
  const pw = await prisma.planned_workouts.findFirst({
    where: { workoutId: { not: null }, workoutCompleted: true },
    select: { planId: true, workoutId: true, planDay: true },
    orderBy: { updatedAt: "desc" },
  });
  if (!pw?.planId || !pw.workoutId) {
    console.log("SMOKE_SKIP: no stamped planned workout in DB");
    return;
  }

  const plan = await prisma.training_plans.findUnique({
    where: { id: pw.planId },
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
  if (!plan?.startDate) {
    console.log("SMOKE_SKIP: plan missing or no startDate");
    return;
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

  const week = await loadPlanWeekPerformance({
    planId: plan.id,
    athleteId: plan.athleteId,
    planStartDate: plan.startDate,
    planSchedule: resolvePlanScheduleFromPlanRow(plan),
    weekNumber: 1,
    storedTotalWeeks: plan.totalWeeks,
    raceDate,
    raceName,
    raceDistanceMiles,
  });

  const loaded = await loadWorkoutForAnalysis({
    workoutId: pw.workoutId,
    athleteId: plan.athleteId,
  });
  if (!loaded) {
    console.error("SMOKE_FAIL: workout analysis missing");
    process.exit(1);
  }

  const summary = toStaffWorkoutExecutionSummary(
    loaded.workout,
    loaded.performanceAnalysis,
    pw.planDay?.slice(0, 10) ?? null,
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        planId: pw.planId,
        weekDays: week.weekDays.length,
        stampedDays: week.weekDays.filter((d) => d.workoutId).length,
        execution: {
          workoutId: summary.workoutId,
          headline: summary.executionHeadline,
          phaseLaps: summary.performanceAnalysis.phaseAwareLaps.length,
          garminLinked: summary.garminDetailActivityId != null,
        },
      },
      null,
      2,
    ),
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());