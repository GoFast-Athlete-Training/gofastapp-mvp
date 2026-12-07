import assert from "node:assert/strict";
import { test } from "node:test";
import { toStaffWorkoutExecutionSummary } from "./staff-workout-execution-summary";
import type { WorkoutPerformanceAnalysis } from "./workout-performance-analysis";

const minimalAnalysis = {
  hasActivityDetail: true,
  hasSegmentActuals: true,
  hasWorkSegmentActuals: true,
  analysisMode: "pace_for_pace" as const,
  requiresDetailForTargetAnalysis: false,
  requiresPaceForPaceAnalysis: true,
  requiresSegmentLevelPaceForPace: true,
  canJudgeTargetPace: true,
  lapSource: "activity_detail" as const,
  workSegmentActual: null,
  workRepsOnTarget: null,
  completionOnlyMessage: null,
  paceForPaceError: null,
  executionHeadline: "2 of 2 work reps on target",
  executionVerdict: null,
  phaseAwareLaps: [
    {
      segmentId: "seg1",
      lapIndex: 0,
      phase: "work" as const,
      segmentTitle: "Interval",
      paceSecPerMile: 400,
      targetPaceSecPerMile: 405,
      targetPaceSecPerMileHigh: 415,
    },
  ],
  activityMileLaps: [],
  activityDerivedLaps: [],
  hasRealPrescription: true,
  scorecard: {
    distanceStatus: "in_range",
    paceStatus: "in_range",
    completionStatus: "complete",
  },
} satisfies WorkoutPerformanceAnalysis;

test("staff execution summary includes performanceAnalysis for coach lap UI", () => {
  const summary = toStaffWorkoutExecutionSummary(
    {
      id: "w1",
      title: "Tempo",
      workoutType: "Tempo",
      estimatedDistanceInMeters: 8000,
      actualDistanceMeters: 8100,
      actualAvgPaceSecPerMile: 420,
      paceDeltaSecPerMile: -5,
      garminDetailActivityId: "act1",
      garmin_detail_activity: { activityName: "Morning Run" },
    } as Parameters<typeof toStaffWorkoutExecutionSummary>[0],
    minimalAnalysis,
    "2026-12-01",
  );
  assert.equal(summary.workoutId, "w1");
  assert.equal(summary.activityName, "Morning Run");
  assert.equal(summary.performanceAnalysis.executionHeadline, minimalAnalysis.executionHeadline);
  assert.equal(summary.performanceAnalysis.phaseAwareLaps.length, 1);
});