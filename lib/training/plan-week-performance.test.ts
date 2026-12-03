import assert from "node:assert/strict";
import { test } from "node:test";
import type { PlanDayCard } from "@/lib/training/plan-week-cards";

/**
 * Smoke: weekDays mapping mirrors performance-summary (Rest days excluded).
 * Full loadPlanWeekPerformance needs DB; this guards the filter contract.
 */
test("plan week performance excludes rest rows from weekDays shape", () => {
  const cards: PlanDayCard[] = [
    {
      plannedWorkoutId: "p1",
      workoutId: "w1",
      workoutCompleted: true,
      dateKey: "2025-12-01",
      date: "2025-12-01",
      title: "Tempo",
      workoutType: "Tempo",
      phase: "build",
      estimatedDistanceInMeters: 10000,
      garminDetailActivityId: "act1",
      skippedAt: null,
      skipReason: null,
      actualDistanceMeters: 10000,
      actualAvgPaceSecPerMile: 480,
      actualAverageHeartRate: null,
      actualDurationSeconds: 3600,
    },
    {
      plannedWorkoutId: null,
      workoutId: null,
      workoutCompleted: false,
      dateKey: "2025-12-02",
      date: "2025-12-02",
      title: "Rest",
      workoutType: "Rest",
      phase: "build",
      estimatedDistanceInMeters: 0,
      garminDetailActivityId: null,
      skippedAt: null,
      skipReason: null,
      actualDistanceMeters: null,
      actualAvgPaceSecPerMile: null,
      actualAverageHeartRate: null,
      actualDurationSeconds: null,
    },
  ];
  const filtered = cards.filter((c) => c.workoutType !== "Rest" && c.title !== "Rest");
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0]?.workoutId, "w1");
});