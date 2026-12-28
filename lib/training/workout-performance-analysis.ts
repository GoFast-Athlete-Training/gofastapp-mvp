/**
 * Unified performance analysis: detail readiness + work-segment actuals (reps only).
 * Used by workout GET, AnalysisDeepPanel, coach feedback, and workout detail UI.
 */

import {
  normalizePaceTargetEncodingVersion,
  storedPaceSecondsKmToSecondsPerMile,
} from "@/lib/workout-generator/pace-calculator";
import { paceVsTargetLabel, type PaceVsTargetLabel } from "@/lib/training/pace-comparison-display";
import {
  distanceStatus,
  distanceStatusBadgeText,
  distanceStatusMessage,
  type DistanceStatus,
} from "@/lib/training/run-result-status";
import { isRecoveryTitle } from "@/lib/training/segment-summary";
import { requiresDetailForTargetAnalysis } from "@/lib/training/structured-workout-types";
import {
  requiresPaceForPaceAnalysis,
  requiresSegmentLevelPaceForPace,
} from "@/lib/training/workout-paced-segments";
import type { ActivityMileLapRow } from "@/lib/training/activity-mile-laps";
import {
  mapDerivedLapsForClient,
  type ActivityDerivedLapRow,
} from "@/lib/training/activity-detail-projection";
import { normalizeActivityLapsPreferDetail } from "@/lib/training/lap-converter";
import { NO_DETAIL_SUPPORT_MESSAGE, workoutHasLapPaceDeltas } from "./workout-pace-analyzer";
import { formatSecPerMile } from "@/lib/training/race-projection";
import {
  deriveWorkoutVisualCategory,
  type WorkoutVisualCategory,
} from "@/lib/training/workout-visual-category";

export { requiresDetailForTargetAnalysis } from "@/lib/training/structured-workout-types";
export {
  requiresPaceForPaceAnalysis,
  requiresSegmentLevelPaceForPace,
  workoutHasPacedWorkSegments,
} from "@/lib/training/workout-paced-segments";

export type AnalysisMode = "detail" | "completion_only" | "summary_only";

export type SegmentPhase = "warmup" | "work" | "recovery" | "cooldown" | "activity";

export type WorkSegmentActualRow = {
  segmentId: string;
  title: string;
  stepOrder: number;
  targetPaceSecPerMile: number | null;
  targetPaceSecPerMileHigh: number | null;
  actualPaceSecPerMile: number | null;
  actualDurationSeconds: number | null;
  actualDistanceMiles: number | null;
  lapCount: number;
};

export type WorkSegmentActual = {
  actualPaceSecPerMile: number | null;
  /** target − actual; positive = faster than target */
  paceDeltaSecPerMile: number | null;
  targetPaceSecPerMile: number | null;
  targetPaceSecPerMileHigh: number | null;
  workSegmentCount: number;
  segments: WorkSegmentActualRow[];
};

export type WorkRepsOnTarget = {
  onTarget: number;
  total: number;
};

export type WorkSegmentDelta = {
  segmentId: string;
  title: string;
  stepOrder: number;
  actualPaceSecPerMile: number | null;
  targetPaceSecPerMile: number | null;
  targetPaceSecPerMileHigh: number | null;
  /** target − actual; positive = faster than target */
  paceDeltaSecPerMile: number | null;
  vsTargetLabel: PaceVsTargetLabel;
  deltaDisplay: string;
};

export type TotalMilesScorecard = {
  actualMiles: number | null;
  plannedMiles: number | null;
  status: DistanceStatus;
  badge: string;
  message: string | null;
};

export type WorkEffortScorecard = {
  repsOnTarget: number | null;
  totalReps: number | null;
  workMilesOnTarget: number | null;
  totalWorkMiles: number | null;
  workMinutesOnTarget: number | null;
  totalWorkMinutes: number | null;
  workAvgPaceSecPerMile: number | null;
  summary: string | null;
};

export type WorkoutScorecard = {
  totalMiles: TotalMilesScorecard;
  workEffort: WorkEffortScorecard | null;
  workSegmentDeltas: WorkSegmentDelta[];
  completionOnlyMessage: string | null;
};

export type PhaseAwareLapRow = {
  lapOrder: number;
  lapIndex: number;
  segmentId: string;
  segmentTitle: string;
  phase: SegmentPhase;
  paceSecPerMile: number | null;
  avgHr: number | null;
  distanceMiles: number | null;
  /** Easy/Long run work lap that belongs to a multi-mile repeat, not a continuous mile. */
  multiMileRepeat?: boolean;
  targetPaceSecPerMile: number | null;
  targetPaceSecPerMileHigh: number | null;
  vsPlanPaceLabel: string;
  vsPlanTone: "neutral" | "good" | "fast" | "slow";
  /** prescribedMid − actual; positive = faster than prescribed */
  paceDeltaSecPerMile: number | null;
};

export type LapSource = "step" | "auto" | "activity_detail" | "fit" | null;

export type WorkoutPerformanceAnalysis = {
  hasActivityDetail: boolean;
  hasSegmentActuals: boolean;
  hasWorkSegmentActuals: boolean;
  analysisMode: AnalysisMode;
  requiresDetailForTargetAnalysis: boolean;
  /** Always true — every workout is prescribed. */
  requiresPaceForPaceAnalysis: boolean;
  /** When lap/segment bolt is required before rep-level comparison (Intervals, MP blocks). */
  requiresSegmentLevelPaceForPace: boolean;
  canJudgeTargetPace: boolean;
  lapSource: LapSource;
  workSegmentActual: WorkSegmentActual | null;
  workRepsOnTarget: WorkRepsOnTarget | null;
  completionOnlyMessage: string | null;
  /** Explicit Pace for Pace error when structured targets exist but comparison cannot be built. */
  paceForPaceError: string | null;
  executionHeadline: string | null;
  executionVerdict: WorkoutExecutionVerdict | null;
  phaseAwareLaps: PhaseAwareLapRow[];
  /** @deprecated Mile rebuckets — use activityDerivedLaps */
  activityMileLaps: ActivityMileLapRow[];
  /** Raw Garmin laps for recorded runs (FIT preferred). */
  activityDerivedLaps: ActivityDerivedLapRow[];
  hasRealPrescription: boolean;
  scorecard: WorkoutScorecard;
};

export type { ActivityMileLapRow } from "@/lib/training/activity-mile-laps";
export type { ActivityDerivedLapRow } from "@/lib/training/activity-detail-projection";

export type WorkoutExecutionVerdictKind =
  | "mostly_on_target"
  | "partial"
  | "off_plan"
  | "completed_only";

export type WorkoutExecutionVerdict = {
  verdict: WorkoutExecutionVerdictKind;
  plannedSummary: string | null;
  actualSummary: string | null;
  notes: string[];
  category: WorkoutVisualCategory;
};

type SegmentTarget = { type?: string; valueLow?: number; valueHigh?: number; value?: number };

export type PerformanceAnalysisSegmentInput = {
  id: string;
  title: string;
  stepOrder: number;
  targets: unknown;
  paceTargetEncodingVersion: number;
  actualPaceSecPerMile: number | null;
  actualDurationSeconds: number | null;
  actualDistanceMiles: number | null;
  durationValue?: number | null;
  repeatCount?: number | null;
  segment_laps?: Array<{
    id?: string;
    lapIndex?: number;
    avgPaceSecPerMile?: number | null;
    avgHeartRate?: number | null;
    distanceMiles?: number | null;
    prescribedPaceMinSecPerMile?: number | null;
    prescribedPaceMaxSecPerMile?: number | null;
    paceDeltaSecPerMile?: number | null;
  }>;
};

/** True when the workout row reflects a training prescription (not a spawned general run). */
export function workoutHasRealPrescription(workout: {
  planId?: string | null;
  plannedWorkoutId?: string | null;
  segments?: readonly unknown[] | null;
}): boolean {
  if (workout.plannedWorkoutId) return true;
  if (workout.planId) return true;
  return (workout.segments?.length ?? 0) > 0;
}

export type PerformanceAnalysisWorkoutInput = {
  workoutType: string;
  planId?: string | null;
  plannedWorkoutId?: string | null;
  targetPaceSecPerMile: number | null;
  targetPaceSecPerMileHigh: number | null;
  paceDeltaSecPerMile: number | null;
  actualAvgPaceSecPerMile: number | null;
  actualDistanceMeters?: number | null;
  actualDurationSeconds?: number | null;
  estimatedDistanceInMeters?: number | null;
  completedActivityDetailJson?: unknown;
  garminDetailActivityId?: string | null;
  garmin_detail_activity?: {
    detailData?: unknown;
    fitLapData?: unknown;
    hydratedAt?: Date | null;
  } | null;
  segmentExecutionStatus?: string | null;
  segmentExecutionLapCount?: number | null;
  segmentExecutionSegmentCount?: number | null;
  segments: PerformanceAnalysisSegmentInput[];
};

function isBookendTitle(title: string): boolean {
  const t = title.toLowerCase();
  return t.includes("warm") || t.includes("cool");
}

export function classifySegmentPhase(title: string | null | undefined): SegmentPhase {
  if (!title) return "work";
  const t = title.toLowerCase();
  if (t.includes("warm")) return "warmup";
  if (t.includes("cool")) return "cooldown";
  if (isRecoveryTitle(title)) return "recovery";
  return "work";
}

export function isWorkSegmentTitle(title: string | null | undefined): boolean {
  return classifySegmentPhase(title) === "work";
}

/** Odd lap indices within a repeat block on one segment are recovery jogs. */
function isRecoveryLapWithinRepeatBlock(lapIndexInSegment: number): boolean {
  return lapIndexInSegment % 2 === 1;
}

function lapHasStampedWorkPrescription(lap: {
  prescribedPaceMinSecPerMile?: number | null;
  prescribedPaceMaxSecPerMile?: number | null;
}): boolean {
  return (
    lap.prescribedPaceMinSecPerMile != null || lap.prescribedPaceMaxSecPerMile != null
  );
}

/** Per-lap phase — do not inherit Interval title for recovery jogs. */
export function classifyLapPhase(params: {
  segmentTitle: string;
  lapIndexInSegment: number;
  segmentLapCount: number;
  prescribedMin?: number | null;
  prescribedMax?: number | null;
  distanceMiles?: number | null;
  repDistanceMiles?: number | null;
}): SegmentPhase {
  const titlePhase = classifySegmentPhase(params.segmentTitle);
  if (titlePhase !== "work") return titlePhase;

  if (
    lapHasStampedWorkPrescription({
      prescribedPaceMinSecPerMile: params.prescribedMin,
      prescribedPaceMaxSecPerMile: params.prescribedMax,
    })
  ) {
    return "work";
  }

  const rep = params.repDistanceMiles;
  if (rep != null && rep > 1.1) {
    if (
      params.distanceMiles != null &&
      params.distanceMiles > 0 &&
      params.distanceMiles < 0.45
    ) {
      return "recovery";
    }
    return "work";
  }
  if (
    params.distanceMiles != null &&
    rep != null &&
    rep > 0 &&
    rep < 0.9 &&
    params.segmentLapCount > 1
  ) {
    return params.distanceMiles < rep * 0.75 ? "recovery" : "work";
  }

  // Collapsed 400×8: work + recovery jogs on one segment row, no separate Recovery bolt
  if (params.segmentLapCount > 1 && !isBookendTitle(params.segmentTitle)) {
    return isRecoveryLapWithinRepeatBlock(params.lapIndexInSegment)
      ? "recovery"
      : "work";
  }

  return "work";
}

function paceTargetSecPerMileFromSegment(
  targets: unknown,
  paceTargetEncodingVersion: number
): number | null {
  if (!Array.isArray(targets) || targets.length === 0) return null;
  const t = targets[0] as SegmentTarget;
  if (!t?.type || String(t.type).toUpperCase() !== "PACE") return null;
  const low = t.valueLow ?? t.value;
  if (low == null || typeof low !== "number" || low <= 0) return null;
  const enc = normalizePaceTargetEncodingVersion(paceTargetEncodingVersion);
  return Math.round(storedPaceSecondsKmToSecondsPerMile(low, enc));
}

function paceTargetHighSecPerMileFromSegment(
  targets: unknown,
  paceTargetEncodingVersion: number
): number | null {
  if (!Array.isArray(targets) || targets.length === 0) return null;
  const t = targets[0] as SegmentTarget;
  if (!t?.type || String(t.type).toUpperCase() !== "PACE") return null;
  const highRaw = t.valueHigh;
  if (highRaw == null || typeof highRaw !== "number" || highRaw <= 0) return null;
  const enc = normalizePaceTargetEncodingVersion(paceTargetEncodingVersion);
  return Math.round(storedPaceSecondsKmToSecondsPerMile(highRaw, enc));
}

function pickWorkTargetFromSegments(
  segments: PerformanceAnalysisSegmentInput[]
): { targetSecPerMile: number | null; targetSecPerMileHigh: number | null } {
  const sorted = [...segments]
    .filter((s) => isWorkSegmentTitle(s.title))
    .sort((a, b) => a.stepOrder - b.stepOrder);

  for (const seg of sorted) {
    const p = paceTargetSecPerMileFromSegment(seg.targets, seg.paceTargetEncodingVersion);
    if (p != null) {
      return {
        targetSecPerMile: p,
        targetSecPerMileHigh: paceTargetHighSecPerMileFromSegment(
          seg.targets,
          seg.paceTargetEncodingVersion
        ),
      };
    }
  }
  return { targetSecPerMile: null, targetSecPerMileHigh: null };
}

export function countWorkRepsOnTarget(
  workSegmentActual: WorkSegmentActual | null
): WorkRepsOnTarget | null {
  if (!workSegmentActual) return null;
  let onTarget = 0;
  let total = 0;
  for (const row of workSegmentActual.segments) {
    if (row.actualPaceSecPerMile == null) continue;
    total++;
    if (isWorkSegmentOnTarget(row)) onTarget++;
  }
  if (total === 0) return null;
  return { onTarget, total };
}

function isWorkSegmentOnTarget(row: WorkSegmentActualRow): boolean {
  if (row.actualPaceSecPerMile == null) return false;
  const label = paceVsTargetLabel(
    row.actualPaceSecPerMile,
    row.targetPaceSecPerMile,
    row.targetPaceSecPerMileHigh ?? row.targetPaceSecPerMile
  );
  return label === "in_range" || label === "faster";
}

export function formatWorkSegmentDeltaDisplay(row: WorkSegmentActualRow): string {
  if (row.actualPaceSecPerMile == null || row.targetPaceSecPerMile == null) return "—";
  const label = paceVsTargetLabel(
    row.actualPaceSecPerMile,
    row.targetPaceSecPerMile,
    row.targetPaceSecPerMileHigh ?? row.targetPaceSecPerMile
  );
  if (label === "in_range") return "On target";
  const delta = row.targetPaceSecPerMile - row.actualPaceSecPerMile;
  if (delta > 0) return `${Math.round(delta)}s/mi faster`;
  if (delta < 0) return `${Math.abs(Math.round(delta))}s/mi slower`;
  return "On target";
}

export function buildWorkSegmentDeltas(
  workSegmentActual: WorkSegmentActual | null
): WorkSegmentDelta[] {
  if (!workSegmentActual) return [];
  return workSegmentActual.segments
    .filter((row) => row.actualPaceSecPerMile != null)
    .map((row) => {
      const vsTargetLabel = paceVsTargetLabel(
        row.actualPaceSecPerMile,
        row.targetPaceSecPerMile,
        row.targetPaceSecPerMileHigh ?? row.targetPaceSecPerMile
      );
      const paceDeltaSecPerMile =
        row.targetPaceSecPerMile != null && row.actualPaceSecPerMile != null
          ? row.targetPaceSecPerMile - row.actualPaceSecPerMile
          : null;
      return {
        segmentId: row.segmentId,
        title: row.title,
        stepOrder: row.stepOrder,
        actualPaceSecPerMile: row.actualPaceSecPerMile,
        targetPaceSecPerMile: row.targetPaceSecPerMile,
        targetPaceSecPerMileHigh: row.targetPaceSecPerMileHigh,
        paceDeltaSecPerMile,
        vsTargetLabel,
        deltaDisplay: formatWorkSegmentDeltaDisplay(row),
      };
    })
    .sort((a, b) => a.stepOrder - b.stepOrder);
}

function computeWorkEffortScorecard(params: {
  workSegmentActual: WorkSegmentActual | null;
  workRepsOnTarget: WorkRepsOnTarget | null;
  requiresSegmentLevel: boolean;
  actualAvgPaceSecPerMile: number | null;
  targetPaceSecPerMile: number | null;
  targetPaceSecPerMileHigh: number | null;
  /** When set, omit segment rep / work-mi copy (mile-based easy/long headline owns pace). */
  suppressSegmentRepSummary?: boolean;
}): WorkEffortScorecard | null {
  const segmentRows =
    params.workSegmentActual?.segments.filter((row) => row.actualPaceSecPerMile != null) ?? [];

  if (segmentRows.length > 0 && params.workSegmentActual) {
    let workMilesOnTarget = 0;
    let totalWorkMiles = 0;
    let workMinutesOnTarget = 0;
    let totalWorkMinutes = 0;

    for (const row of segmentRows) {
      const miles = row.actualDistanceMiles ?? 0;
      const minutes = (row.actualDurationSeconds ?? 0) / 60;
      if (miles > 0) totalWorkMiles += miles;
      if (minutes > 0) totalWorkMinutes += minutes;
      if (isWorkSegmentOnTarget(row)) {
        if (miles > 0) workMilesOnTarget += miles;
        if (minutes > 0) workMinutesOnTarget += minutes;
      }
    }

    const parts: string[] = [];
    if (!params.suppressSegmentRepSummary) {
      if (params.workRepsOnTarget) {
        parts.push(
          `${params.workRepsOnTarget.onTarget} of ${params.workRepsOnTarget.total} reps on target`
        );
      }
      if (totalWorkMiles > 0) {
        parts.push(
          `${workMilesOnTarget.toFixed(1)} of ${totalWorkMiles.toFixed(1)} work mi on target`
        );
      }
    }
    if (!params.suppressSegmentRepSummary) {
      if (totalWorkMinutes > 0 && parts.length === 0) {
        parts.push(
          `${Math.round(workMinutesOnTarget)} of ${Math.round(totalWorkMinutes)} work min on target`
        );
      } else if (params.workRepsOnTarget && parts.length === 0) {
        parts.push(
          `${params.workRepsOnTarget.onTarget} of ${params.workRepsOnTarget.total} segments on target`
        );
      }
    }

    return {
      repsOnTarget: params.workRepsOnTarget?.onTarget ?? null,
      totalReps: params.workRepsOnTarget?.total ?? null,
      workMilesOnTarget: totalWorkMiles > 0 ? workMilesOnTarget : null,
      totalWorkMiles: totalWorkMiles > 0 ? totalWorkMiles : null,
      workMinutesOnTarget: totalWorkMinutes > 0 ? workMinutesOnTarget : null,
      totalWorkMinutes: totalWorkMinutes > 0 ? totalWorkMinutes : null,
      workAvgPaceSecPerMile: params.workSegmentActual.actualPaceSecPerMile,
      summary: parts.length > 0 ? parts.join(" · ") : null,
    };
  }

  if (params.requiresSegmentLevel) return null;
  if (params.actualAvgPaceSecPerMile == null || params.targetPaceSecPerMile == null) return null;

  const label = paceVsTargetLabel(
    params.actualAvgPaceSecPerMile,
    params.targetPaceSecPerMile,
    params.targetPaceSecPerMileHigh ?? params.targetPaceSecPerMile
  );
  let summary: string | null = null;
  if (label === "in_range") summary = "Pace in range";
  else if (label === "faster") summary = "Pace faster than target";
  else if (label === "slower") summary = "Pace slower than target";

  return {
    repsOnTarget: null,
    totalReps: null,
    workMilesOnTarget: null,
    totalWorkMiles: null,
    workMinutesOnTarget: null,
    totalWorkMinutes: null,
    workAvgPaceSecPerMile: params.actualAvgPaceSecPerMile,
    summary,
  };
}

export function computeWorkoutScorecard(params: {
  workout: PerformanceAnalysisWorkoutInput;
  analysis: Omit<WorkoutPerformanceAnalysis, "scorecard" | "activityMileLaps" | "hasRealPrescription">;
  hasRealPrescription: boolean;
}): WorkoutScorecard {
  const { workout, analysis, hasRealPrescription } = params;
  const actualMiles =
    workout.actualDistanceMeters != null && workout.actualDistanceMeters > 0
      ? workout.actualDistanceMeters / 1609.34
      : null;
  const plannedMeters =
    hasRealPrescription && workout.estimatedDistanceInMeters != null
      ? workout.estimatedDistanceInMeters
      : null;
  const plannedMiles =
    plannedMeters != null && plannedMeters > 0 ? plannedMeters / 1609.34 : null;
  const distStatus = distanceStatus(plannedMeters, workout.actualDistanceMeters);

  const mileTargetCounts = easyLongMileTargetCounts({
    workoutType: workout.workoutType,
    segments: workout.segments,
    workoutTargetLow: workout.targetPaceSecPerMile,
    workoutTargetHigh: workout.targetPaceSecPerMileHigh,
  });

  const workEffort =
    analysis.analysisMode === "completion_only" && !analysis.canJudgeTargetPace
      ? null
      : computeWorkEffortScorecard({
          workSegmentActual: analysis.workSegmentActual,
          workRepsOnTarget: analysis.workRepsOnTarget,
          requiresSegmentLevel: analysis.requiresSegmentLevelPaceForPace,
          actualAvgPaceSecPerMile: workout.actualAvgPaceSecPerMile,
          targetPaceSecPerMile: workout.targetPaceSecPerMile,
          targetPaceSecPerMileHigh: workout.targetPaceSecPerMileHigh,
          suppressSegmentRepSummary: mileTargetCounts != null,
        });

  return {
    totalMiles: {
      actualMiles,
      plannedMiles,
      status: distStatus,
      badge: distanceStatusBadgeText(distStatus),
      message: distanceStatusMessage(plannedMeters, workout.actualDistanceMeters),
    },
    workEffort,
    workSegmentDeltas: buildWorkSegmentDeltas(analysis.workSegmentActual),
    completionOnlyMessage: analysis.completionOnlyMessage,
  };
}

function paceRangeSummary(
  low: number | null,
  high: number | null
): string | null {
  const lo = low != null ? formatSecPerMile(low) : null;
  const hi = high != null ? formatSecPerMile(high) : null;
  if (lo && hi && lo !== hi) return `${lo}–${hi}`;
  return lo ?? hi;
}

/** Easy/Long continuous runs: score work-phase laps as miles (in_range only). */
export function easyLongMileTargetCounts(params: {
  workoutType: string;
  segments: PerformanceAnalysisSegmentInput[];
  workoutTargetLow: number | null;
  workoutTargetHigh: number | null;
}): { onTarget: number; total: number } | null {
  const category = deriveWorkoutVisualCategory(params.workoutType, params.segments);
  if (category !== "EASY" && category !== "LONG") return null;

  const laps = buildPhaseAwareLapRows({
    segments: params.segments,
    workoutTargetLow: params.workoutTargetLow,
    workoutTargetHigh: params.workoutTargetHigh,
  }).filter((lap) => lap.phase === "work" && lap.paceSecPerMile != null);

  if (laps.length < 2) return null;

  let onTarget = 0;
  for (const lap of laps) {
    const label = paceVsTargetLabel(
      lap.paceSecPerMile,
      lap.targetPaceSecPerMile ?? params.workoutTargetLow,
      lap.targetPaceSecPerMileHigh ??
        params.workoutTargetHigh ??
        lap.targetPaceSecPerMile ??
        params.workoutTargetLow
    );
    if (label === "in_range") onTarget++;
  }

  return { onTarget, total: laps.length };
}

function formatEasyLongMileHeadline(counts: { onTarget: number; total: number }): string {
  const unit = counts.total === 1 ? "mile" : "miles";
  return `${counts.onTarget} of ${counts.total} ${unit} on target`;
}

/** Interval blocks: score each work-phase lap, not the collapsed segment row. */
function intervalWorkLapTargetCounts(params: {
  workoutType: string;
  segments: PerformanceAnalysisSegmentInput[];
  workoutTargetLow: number | null;
  workoutTargetHigh: number | null;
}): { onTarget: number; total: number } | null {
  const category = deriveWorkoutVisualCategory(params.workoutType, params.segments);
  if (category !== "INTENSITY" && category !== "HYBRID") return null;

  const laps = buildPhaseAwareLapRows({
    segments: params.segments,
    workoutTargetLow: params.workoutTargetLow,
    workoutTargetHigh: params.workoutTargetHigh,
  }).filter((lap) => lap.phase === "work" && lap.paceSecPerMile != null);

  if (laps.length < 2) return null;

  let onTarget = 0;
  for (const lap of laps) {
    const label = paceVsTargetLabel(
      lap.paceSecPerMile,
      lap.targetPaceSecPerMile ?? params.workoutTargetLow,
      lap.targetPaceSecPerMileHigh ??
        params.workoutTargetHigh ??
        lap.targetPaceSecPerMile ??
        params.workoutTargetLow
    );
    if (label === "in_range" || label === "faster") onTarget++;
  }
  return { onTarget, total: laps.length };
}

export function buildExecutionHeadline(params: {
  scorecard: WorkoutScorecard;
  workRepsOnTarget: WorkRepsOnTarget | null;
  canJudgeTargetPace: boolean;
  completionOnlyMessage: string | null;
  workoutType?: string;
  segments?: PerformanceAnalysisSegmentInput[];
  workoutTargetLow?: number | null;
  workoutTargetHigh?: number | null;
}): string | null {
  const { scorecard, workRepsOnTarget, canJudgeTargetPace, completionOnlyMessage } = params;

  if (
    params.workoutType != null &&
    params.segments != null &&
    params.workoutTargetLow !== undefined
  ) {
    const mileCounts = easyLongMileTargetCounts({
      workoutType: params.workoutType,
      segments: params.segments,
      workoutTargetLow: params.workoutTargetLow ?? null,
      workoutTargetHigh: params.workoutTargetHigh ?? null,
    });
    if (mileCounts) return formatEasyLongMileHeadline(mileCounts);

    const repCounts = intervalWorkLapTargetCounts({
      workoutType: params.workoutType,
      segments: params.segments,
      workoutTargetLow: params.workoutTargetLow ?? null,
      workoutTargetHigh: params.workoutTargetHigh ?? null,
    });
    if (repCounts) return `${repCounts.onTarget} of ${repCounts.total} reps on target`;
  }

  if (workRepsOnTarget != null && workRepsOnTarget.total > 0) {
    return `${workRepsOnTarget.onTarget} of ${workRepsOnTarget.total} work reps on target`;
  }

  if (scorecard.workEffort?.summary) {
    return scorecard.workEffort.summary;
  }

  if (canJudgeTargetPace && scorecard.totalMiles.message) {
    return scorecard.totalMiles.message;
  }

  if (scorecard.totalMiles.badge && scorecard.totalMiles.status !== "on_plan") {
    return scorecard.totalMiles.message ?? scorecard.totalMiles.badge;
  }

  return completionOnlyMessage ?? scorecard.completionOnlyMessage;
}

export function buildWorkoutExecutionVerdict(params: {
  scorecard: WorkoutScorecard;
  workRepsOnTarget: WorkRepsOnTarget | null;
  canJudgeTargetPace: boolean;
  analysisMode: AnalysisMode;
  workoutType: string;
  segments?: PerformanceAnalysisSegmentInput[];
  targetPaceSecPerMile: number | null;
  targetPaceSecPerMileHigh: number | null;
  actualAvgPaceSecPerMile: number | null;
  actualDistanceMeters?: number | null;
  actualDurationSeconds?: number | null;
  hasRealPrescription: boolean;
}): WorkoutExecutionVerdict | null {
  const category = deriveWorkoutVisualCategory(params.workoutType, params.segments);
  const notes: string[] = [];

  const plannedMiles = params.scorecard.totalMiles.plannedMiles;
  const actualMiles = params.scorecard.totalMiles.actualMiles;
  const distStatus = params.scorecard.totalMiles.status;

  const actualParts: string[] = [];
  if (actualMiles != null) actualParts.push(`${actualMiles.toFixed(1)} mi`);
  if (params.actualAvgPaceSecPerMile != null) {
    actualParts.push(formatSecPerMile(params.actualAvgPaceSecPerMile) ?? "—");
  }
  if (params.actualDurationSeconds != null && params.actualDurationSeconds > 0) {
    actualParts.push(`${Math.round(params.actualDurationSeconds / 60)} min`);
  }
  const actualSummary = actualParts.length > 0 ? actualParts.join(" · ") : null;

  if (!params.hasRealPrescription) {
    return {
      verdict: "completed_only",
      plannedSummary: null,
      actualSummary,
      notes: [],
      category,
    };
  }

  const plannedParts: string[] = [];
  if (plannedMiles != null) plannedParts.push(`${plannedMiles.toFixed(1)} mi planned`);
  const pacePlan = paceRangeSummary(
    params.targetPaceSecPerMile,
    params.targetPaceSecPerMileHigh
  );
  if (pacePlan) plannedParts.push(pacePlan);
  const plannedSummary = plannedParts.length > 0 ? plannedParts.join(" · ") : null;

  if (params.analysisMode === "completion_only" && !params.canJudgeTargetPace) {
    return {
      verdict: "completed_only",
      plannedSummary,
      actualSummary,
      notes: params.scorecard.completionOnlyMessage
        ? [params.scorecard.completionOnlyMessage]
        : [],
      category,
    };
  }

  let verdict: WorkoutExecutionVerdictKind = "completed_only";
  const paceSummary = params.scorecard.workEffort?.summary;

  if (category === "INTENSITY" || category === "HYBRID") {
    const lapCounts =
      params.segments != null
        ? intervalWorkLapTargetCounts({
            workoutType: params.workoutType,
            segments: params.segments,
            workoutTargetLow: params.targetPaceSecPerMile,
            workoutTargetHigh: params.targetPaceSecPerMileHigh,
          })
        : null;
    const wr = lapCounts ?? params.workRepsOnTarget;
    if (wr && wr.total > 0) {
      const ratio = wr.onTarget / wr.total;
      if (ratio >= 1) verdict = "mostly_on_target";
      else if (ratio > 0) verdict = "partial";
      else verdict = "off_plan";
    } else if (paceSummary) {
      const s = paceSummary.toLowerCase();
      if (s.includes("in range") || s.includes("on target")) verdict = "mostly_on_target";
      else verdict = "partial";
    }
    if (paceSummary) notes.push(paceSummary);
    if (category === "HYBRID" && distStatus === "on_plan") {
      notes.push("Easy envelope on plan");
    }
  } else if (category === "EASY" || category === "LONG") {
    const mileCounts =
      params.segments != null
        ? easyLongMileTargetCounts({
            workoutType: params.workoutType,
            segments: params.segments,
            workoutTargetLow: params.targetPaceSecPerMile,
            workoutTargetHigh: params.targetPaceSecPerMileHigh,
          })
        : null;

    if (mileCounts) {
      const ratio = mileCounts.onTarget / mileCounts.total;
      if (ratio >= 1) verdict = "mostly_on_target";
      else if (ratio > 0) verdict = "partial";
      else verdict = "off_plan";
      if (distStatus !== "on_plan" && actualMiles != null && plannedMiles != null) {
        if (distStatus === "over" && verdict === "mostly_on_target") verdict = "partial";
        else if (distStatus === "short" && ratio === 0) verdict = "off_plan";
      }
    } else {
      const paceInRange = paceSummary === "Pace in range";
      const pacePartial =
        paceSummary === "Pace faster than target" || paceSummary === "Pace slower than target";

      if (distStatus === "on_plan" && (paceInRange || (!paceSummary && params.canJudgeTargetPace))) {
        verdict = "mostly_on_target";
      } else if (distStatus === "on_plan" && pacePartial) {
        verdict = "partial";
      } else if (distStatus === "on_plan") {
        verdict = "mostly_on_target";
      } else if (actualMiles != null && plannedMiles != null) {
        verdict = distStatus === "over" ? "partial" : "off_plan";
      }
      if (paceSummary) notes.push(paceSummary);
    }
    if (params.scorecard.totalMiles.message) notes.push(params.scorecard.totalMiles.message);
  } else if (category === "RACE") {
    verdict = "completed_only";
    if (params.scorecard.totalMiles.message) notes.push(params.scorecard.totalMiles.message);
  }

  return { verdict, plannedSummary, actualSummary, notes, category };
}

export function formatCompletionOnlyMessage(params: {
  actualDistanceMeters?: number | null;
  actualDurationSeconds?: number | null;
}): string {
  const parts: string[] = ["Nice work"];
  const detailParts: string[] = [];
  if (params.actualDistanceMeters != null && params.actualDistanceMeters > 0) {
    detailParts.push(`you completed ${(params.actualDistanceMeters / 1609.34).toFixed(2)} mi`);
  }
  if (params.actualDurationSeconds != null && params.actualDurationSeconds > 0) {
    detailParts.push(`in ${Math.round(params.actualDurationSeconds / 60)} min`);
  }
  if (detailParts.length > 0) {
    parts.push(`— ${detailParts.join(" ")}`);
  }
  return `${parts.join(" ")}.`;
}

export function formatAlignmentFailedMessage(params: {
  lapCount?: number | null;
  segmentCount?: number | null;
  actualDistanceMeters?: number | null;
  actualDurationSeconds?: number | null;
}): string {
  const lapCount = params.lapCount ?? null;
  const segmentCount = params.segmentCount ?? null;
  if (lapCount != null && segmentCount != null) {
    return `Garmin detail is available, but activity laps (${lapCount}) did not match planned steps (${segmentCount}), so Pace for Pace could not be generated.`;
  }
  return "Garmin detail is available, but laps did not match the planned steps, so Pace for Pace could not be generated.";
}

export function formatPaceForPaceUnavailableMessage(params: {
  hasActivityDetail: boolean;
  segmentExecutionStatus?: string | null;
  lapCount?: number | null;
  segmentCount?: number | null;
}): string {
  if (!params.hasActivityDetail) {
    return NO_DETAIL_SUPPORT_MESSAGE;
  }
  if (params.segmentExecutionStatus === "ALIGNMENT_FAILED") {
    return formatAlignmentFailedMessage({
      lapCount: params.lapCount,
      segmentCount: params.segmentCount,
    });
  }
  return "Pace for Pace analysis has not been generated for this activity yet.";
}

function formatStructuredExecutionHeadline(
  workRepsOnTarget: WorkRepsOnTarget | null,
  workSegmentActual: WorkSegmentActual | null
): string | null {
  if (workRepsOnTarget) {
    return `${workRepsOnTarget.onTarget} of ${workRepsOnTarget.total} work reps on target`;
  }
  if (workSegmentActual?.actualPaceSecPerMile != null) {
    return "Work rep pace available";
  }
  return null;
}

function formatEasyLongExecutionHeadline(params: {
  segments: PerformanceAnalysisSegmentInput[];
  workoutTargetLow: number | null;
  workoutTargetHigh: number | null;
}): string | null {
  const laps = buildPhaseAwareLapRows({
    segments: params.segments,
    workoutTargetLow: params.workoutTargetLow,
    workoutTargetHigh: params.workoutTargetHigh,
  }).filter((lap) => lap.phase === "work" && lap.paceSecPerMile != null);

  if (laps.length === 0) return null;

  let onTarget = 0;
  for (const lap of laps) {
    const label = paceVsTargetLabel(
      lap.paceSecPerMile,
      lap.targetPaceSecPerMile ?? params.workoutTargetLow,
      lap.targetPaceSecPerMileHigh ??
        params.workoutTargetHigh ??
        lap.targetPaceSecPerMile ??
        params.workoutTargetLow
    );
    if (label === "in_range" || label === "faster") onTarget++;
  }

  const unit = laps.length === 1 ? "mile" : "miles";
  return `${onTarget} of ${laps.length} ${unit} on target`;
}

export function phaseAwareVsPlanPaceLabel(params: {
  phase: SegmentPhase;
  paceSecPerMile: number | null;
  targetPaceSecPerMile: number | null;
  targetPaceSecPerMileHigh: number | null;
}): { label: string; tone: PhaseAwareLapRow["vsPlanTone"] } {
  if (params.phase === "warmup") return { label: "Warmup", tone: "neutral" };
  if (params.phase === "cooldown") return { label: "Cooldown", tone: "neutral" };
  if (params.phase === "recovery") return { label: "Recovery", tone: "neutral" };

  if (params.paceSecPerMile == null || params.targetPaceSecPerMile == null) {
    return { label: "—", tone: "neutral" };
  }

  const label = paceVsTargetLabel(
    params.paceSecPerMile,
    params.targetPaceSecPerMile,
    params.targetPaceSecPerMileHigh ?? params.targetPaceSecPerMile
  );

  if (label === "in_range") return { label: "In range", tone: "good" };
  if (label === "faster") return { label: "Faster", tone: "fast" };
  if (label === "slower") return { label: "Slower", tone: "slow" };
  return { label: "—", tone: "neutral" };
}

export function buildPhaseAwareLapRows(params: {
  segments: PerformanceAnalysisSegmentInput[];
  workoutTargetLow: number | null;
  workoutTargetHigh: number | null;
}): PhaseAwareLapRow[] {
  const sorted = [...params.segments].sort((a, b) => a.stepOrder - b.stepOrder);
  type LapEntry = {
    lap: NonNullable<PerformanceAnalysisSegmentInput["segment_laps"]>[number];
    segment: PerformanceAnalysisSegmentInput;
  };
  const flat: LapEntry[] = [];
  for (const segment of sorted) {
    for (const lap of segment.segment_laps ?? []) {
      flat.push({ lap, segment });
    }
  }
  flat.sort((a, b) => {
    const ai = a.lap.lapIndex ?? 0;
    const bi = b.lap.lapIndex ?? 0;
    if (ai !== bi) return ai - bi;
    return a.segment.stepOrder - b.segment.stepOrder;
  });

  const segmentLapCount = new Map<string, number>();
  for (const segment of sorted) {
    segmentLapCount.set(segment.id, segment.segment_laps?.length ?? 0);
  }
  const lapIndexInSegment = new Map<string, number>();

  const rows: PhaseAwareLapRow[] = [];
  let lapOrder = 0;
  for (const { lap, segment } of flat) {
    lapOrder += 1;
    const idxInSeg = lapIndexInSegment.get(segment.id) ?? 0;
    lapIndexInSegment.set(segment.id, idxInSeg + 1);
    const repDistanceMiles =
      segment.repeatCount != null &&
      segment.repeatCount > 1 &&
      segment.durationValue != null &&
      segment.durationValue > 0
        ? segment.durationValue
        : null;
    const phase = classifyLapPhase({
      segmentTitle: segment.title,
      lapIndexInSegment: idxInSeg,
      segmentLapCount: segmentLapCount.get(segment.id) ?? 1,
      prescribedMin: lap.prescribedPaceMinSecPerMile,
      prescribedMax: lap.prescribedPaceMaxSecPerMile,
      distanceMiles: lap.distanceMiles,
      repDistanceMiles,
    });
    const segmentTargetLow = paceTargetSecPerMileFromSegment(
      segment.targets,
      segment.paceTargetEncodingVersion
    );
    const segmentTargetHigh = paceTargetHighSecPerMileFromSegment(
      segment.targets,
      segment.paceTargetEncodingVersion
    );
    const targetLow =
      lap.prescribedPaceMinSecPerMile ??
      (phase === "work" ? (segmentTargetLow ?? params.workoutTargetLow) : null);
    const targetHigh =
      lap.prescribedPaceMaxSecPerMile ??
      (phase === "work"
        ? (segmentTargetHigh ?? params.workoutTargetHigh ?? targetLow)
        : null);
    const storedDelta = lap.paceDeltaSecPerMile ?? null;
    const vs = phaseAwareVsPlanPaceLabel({
      phase,
      paceSecPerMile: lap.avgPaceSecPerMile ?? null,
      targetPaceSecPerMile: targetLow,
      targetPaceSecPerMileHigh: targetHigh,
    });
    rows.push({
      lapOrder,
      lapIndex: lap.lapIndex ?? lapOrder - 1,
      segmentId: segment.id,
      segmentTitle: segment.title,
      phase,
      paceSecPerMile: lap.avgPaceSecPerMile ?? null,
      avgHr: lap.avgHeartRate ?? null,
      distanceMiles: lap.distanceMiles ?? null,
      multiMileRepeat:
        phase === "work" &&
        (segment.repeatCount ?? 0) > 1 &&
        (segment.durationValue ?? 0) > 1.1,
      targetPaceSecPerMile: targetLow,
      targetPaceSecPerMileHigh: targetHigh,
      vsPlanPaceLabel: vs.label,
      vsPlanTone: vs.tone,
      paceDeltaSecPerMile: storedDelta,
    });
  }

  return rows;
}

export function computeWorkSegmentActual(
  segments: PerformanceAnalysisSegmentInput[],
  workoutTargetLow: number | null,
  workoutTargetHigh: number | null
): WorkSegmentActual | null {
  const workSegments = [...segments]
    .filter((s) => isWorkSegmentTitle(s.title))
    .sort((a, b) => a.stepOrder - b.stepOrder);

  if (workSegments.length === 0) return null;

  const rows: WorkSegmentActualRow[] = workSegments.map((seg) => ({
    segmentId: seg.id,
    title: seg.title,
    stepOrder: seg.stepOrder,
    targetPaceSecPerMile: paceTargetSecPerMileFromSegment(
      seg.targets,
      seg.paceTargetEncodingVersion
    ),
    targetPaceSecPerMileHigh: paceTargetHighSecPerMileFromSegment(
      seg.targets,
      seg.paceTargetEncodingVersion
    ),
    actualPaceSecPerMile: seg.actualPaceSecPerMile,
    actualDurationSeconds: seg.actualDurationSeconds,
    actualDistanceMiles: seg.actualDistanceMiles,
    lapCount: seg.segment_laps?.length ?? 0,
  }));

  let paceWeighted = 0;
  let paceWeight = 0;
  for (const row of rows) {
    if (row.actualPaceSecPerMile != null && (row.actualDurationSeconds ?? 0) > 0) {
      paceWeighted += row.actualPaceSecPerMile * (row.actualDurationSeconds as number);
      paceWeight += row.actualDurationSeconds as number;
    }
  }

  const actualPaceSecPerMile =
    paceWeight > 0 ? Math.round(paceWeighted / paceWeight) : null;

  const segmentTargets = pickWorkTargetFromSegments(segments);
  const targetPaceSecPerMile = segmentTargets.targetSecPerMile ?? workoutTargetLow;
  const targetPaceSecPerMileHigh =
    segmentTargets.targetSecPerMileHigh ?? workoutTargetHigh;

  let paceDeltaSecPerMile: number | null = null;
  if (targetPaceSecPerMile != null && actualPaceSecPerMile != null) {
    paceDeltaSecPerMile = targetPaceSecPerMile - actualPaceSecPerMile;
  }

  return {
    actualPaceSecPerMile,
    paceDeltaSecPerMile,
    targetPaceSecPerMile,
    targetPaceSecPerMileHigh,
    workSegmentCount: rows.length,
    segments: rows,
  };
}

function resolveSegmentActualPace(seg: PerformanceAnalysisSegmentInput): number | null {
  if (seg.actualPaceSecPerMile != null) return seg.actualPaceSecPerMile;
  const laps = seg.segment_laps ?? [];
  let paceWeighted = 0;
  let weight = 0;
  for (const lap of laps) {
    const pace = lap.avgPaceSecPerMile;
    if (pace == null) continue;
    const w = lap.distanceMiles ?? 1;
    paceWeighted += pace * w;
    weight += w;
  }
  return weight > 0 ? Math.round(paceWeighted / weight) : null;
}

/** Plan segment with a pace prescription + actual pace → prescribed vs actual rows. */
export function computePrescribedSegmentActuals(
  segments: PerformanceAnalysisSegmentInput[],
  workoutTargetLow: number | null,
  workoutTargetHigh: number | null
): WorkSegmentActual | null {
  const sorted = [...segments].sort((a, b) => a.stepOrder - b.stepOrder);
  const rows: WorkSegmentActualRow[] = [];

  for (const seg of sorted) {
    let targetPaceSecPerMile = paceTargetSecPerMileFromSegment(
      seg.targets,
      seg.paceTargetEncodingVersion
    );
    let targetPaceSecPerMileHigh = paceTargetHighSecPerMileFromSegment(
      seg.targets,
      seg.paceTargetEncodingVersion
    );
    if (targetPaceSecPerMile == null && isWorkSegmentTitle(seg.title)) {
      targetPaceSecPerMile = workoutTargetLow;
      targetPaceSecPerMileHigh = workoutTargetHigh;
    }
    if (targetPaceSecPerMile == null) continue;

    const actualPaceSecPerMile = resolveSegmentActualPace(seg);
    if (actualPaceSecPerMile == null) continue;

    rows.push({
      segmentId: seg.id,
      title: seg.title,
      stepOrder: seg.stepOrder,
      targetPaceSecPerMile,
      targetPaceSecPerMileHigh,
      actualPaceSecPerMile,
      actualDurationSeconds: seg.actualDurationSeconds,
      actualDistanceMiles: seg.actualDistanceMiles,
      lapCount: seg.segment_laps?.length ?? 0,
    });
  }

  if (rows.length === 0) return null;

  let paceWeighted = 0;
  let paceWeight = 0;
  for (const row of rows) {
    if (row.actualPaceSecPerMile != null && (row.actualDurationSeconds ?? 0) > 0) {
      paceWeighted += row.actualPaceSecPerMile * (row.actualDurationSeconds as number);
      paceWeight += row.actualDurationSeconds as number;
    }
  }
  const actualPaceSecPerMile =
    paceWeight > 0
      ? Math.round(paceWeighted / paceWeight)
      : (rows[0]?.actualPaceSecPerMile ?? null);

  const segmentTargets = pickWorkTargetFromSegments(segments);
  const targetPaceSecPerMile = segmentTargets.targetSecPerMile ?? workoutTargetLow;
  const targetPaceSecPerMileHigh =
    segmentTargets.targetSecPerMileHigh ?? workoutTargetHigh;

  let paceDeltaSecPerMile: number | null = null;
  if (targetPaceSecPerMile != null && actualPaceSecPerMile != null) {
    paceDeltaSecPerMile = targetPaceSecPerMile - actualPaceSecPerMile;
  }

  return {
    actualPaceSecPerMile,
    paceDeltaSecPerMile,
    targetPaceSecPerMile,
    targetPaceSecPerMileHigh,
    workSegmentCount: rows.length,
    segments: rows,
  };
}

function segmentHasActuals(seg: PerformanceAnalysisSegmentInput): boolean {
  return (
    seg.actualPaceSecPerMile != null ||
    seg.actualDurationSeconds != null ||
    seg.actualDistanceMiles != null ||
    (seg.segment_laps?.length ?? 0) > 0
  );
}

/**
 * @deprecated Legacy 1:1 lap-per-row gate. Prefer {@link structuredSegmentExecutionReady}.
 * Repeat blocks (e.g. 400×8) bolt many laps onto one segment row by design.
 */
export function structuredSegmentLapsAligned(
  segments: PerformanceAnalysisSegmentInput[]
): boolean {
  if (segments.length === 0) return false;
  const sorted = [...segments].sort((a, b) => a.stepOrder - b.stepOrder);
  return sorted.every((s) => (s.segment_laps?.length ?? 0) === 1);
}

function workSegmentHasBolt(seg: PerformanceAnalysisSegmentInput): boolean {
  return seg.actualPaceSecPerMile != null || (seg.segment_laps?.length ?? 0) > 0;
}

/**
 * Structured workouts: trust matcher bolt — work segments with laps/actuals,
 * ALIGNED status, or a written rollup. Display must not re-gate on 1:1 lap count.
 */
export function structuredSegmentExecutionReady(
  workout: Pick<
    PerformanceAnalysisWorkoutInput,
    "segments" | "segmentExecutionStatus"
  >
): boolean {
  if (workoutHasLapPaceDeltas(workout.segments)) {
    return workout.segmentExecutionStatus !== "ALIGNMENT_FAILED";
  }

  const workSegments = workout.segments.filter((s) => isWorkSegmentTitle(s.title));
  if (workSegments.length === 0) return false;

  const hasWorkBolt = workSegments.some(workSegmentHasBolt);
  if (!hasWorkBolt) return false;

  if (workout.segmentExecutionStatus === "ALIGNMENT_FAILED") {
    return false;
  }

  return workout.segmentExecutionStatus === "ALIGNED";
}

export function resolveLapSource(params: {
  requiresDetail: boolean;
  hasSegmentLaps: boolean;
  hasFitLapData?: boolean;
  hasDetailLapData?: boolean;
}): LapSource {
  if (!params.hasSegmentLaps) return null;
  if (params.hasFitLapData && !params.hasDetailLapData) return "fit";
  return params.requiresDetail ? "step" : "auto";
}

export function computeWorkoutPerformanceAnalysis(
  workout: PerformanceAnalysisWorkoutInput
): WorkoutPerformanceAnalysis {
  const hasRealPrescription = workoutHasRealPrescription(workout);

  const hasDetailLapData =
    workout.completedActivityDetailJson != null ||
    workout.garmin_detail_activity?.detailData != null ||
    workout.garmin_detail_activity?.hydratedAt != null;
  const hasFitLapData =
    workout.garmin_detail_activity?.fitLapData != null &&
    typeof workout.garmin_detail_activity.fitLapData === "object";
  const hasActivityDetail = hasDetailLapData || hasFitLapData;

  const workSegments = workout.segments.filter((s) => isWorkSegmentTitle(s.title));
  const hasSegmentActuals = workout.segments.some(segmentHasActuals);
  const hasWorkSegmentActuals = workSegments.some(
    (s) => s.actualPaceSecPerMile != null || (s.segment_laps?.length ?? 0) > 0
  );

  const requiresDetail = requiresDetailForTargetAnalysis(
    workout.workoutType,
    workout.segments
  );
  const requiresPaceForPace = true;
  const requiresSegmentLevel = requiresSegmentLevelPaceForPace(
    workout.workoutType,
    workout.segments
  );

  const workSegmentActual = computePrescribedSegmentActuals(
    workout.segments,
    workout.targetPaceSecPerMile,
    workout.targetPaceSecPerMileHigh
  );

  const hasPrescribedSegmentComparison = workoutHasLapPaceDeltas(workout.segments);

  const canCompareWholeRun = false;

  const hasSegmentLaps = workout.segments.some((s) => (s.segment_laps?.length ?? 0) > 0);
  const lapSource = resolveLapSource({
    requiresDetail: requiresSegmentLevel,
    hasSegmentLaps,
    hasFitLapData,
    hasDetailLapData,
  });

  let analysisMode: AnalysisMode = "completion_only";
  if (hasPrescribedSegmentComparison || hasSegmentLaps || hasSegmentActuals) {
    analysisMode = "detail";
  } else if (requiresSegmentLevel && workout.garminDetailActivityId) {
    if (!hasActivityDetail || workout.segmentExecutionStatus === "ALIGNMENT_FAILED") {
      analysisMode = "completion_only";
    } else {
      analysisMode = "summary_only";
    }
  } else if (workout.garminDetailActivityId) {
    analysisMode = "summary_only";
  }

  const canJudgeTargetPace = hasPrescribedSegmentComparison;

  const workRepsOnTarget = hasPrescribedSegmentComparison
    ? countWorkRepsOnTarget(workSegmentActual)
    : null;

  const paceForPaceError =
    requiresSegmentLevel &&
    !hasPrescribedSegmentComparison &&
    workout.garminDetailActivityId
      ? formatPaceForPaceUnavailableMessage({
          hasActivityDetail,
          segmentExecutionStatus: workout.segmentExecutionStatus,
          lapCount: workout.segmentExecutionLapCount,
          segmentCount: workout.segmentExecutionSegmentCount,
        })
      : null;

  const completionOnlyMessage =
    paceForPaceError ??
    (analysisMode === "completion_only" && !hasPrescribedSegmentComparison
      ? formatCompletionOnlyMessage({
          actualDistanceMeters: workout.actualDistanceMeters,
          actualDurationSeconds: workout.actualDurationSeconds,
        })
      : null);

  const phaseAwareLaps = hasSegmentLaps
    ? buildPhaseAwareLapRows({
        segments: workout.segments,
        workoutTargetLow: workout.targetPaceSecPerMile,
        workoutTargetHigh: workout.targetPaceSecPerMileHigh,
      })
    : [];

  const activityMileLaps: ActivityMileLapRow[] = [];
  const normalizedActivityLaps = workout.garminDetailActivityId
    ? normalizeActivityLapsPreferDetail({
        detailData:
          workout.completedActivityDetailJson ??
          workout.garmin_detail_activity?.detailData,
        fitLapData: workout.garmin_detail_activity?.fitLapData,
      })
    : [];
  const mappedDerivedLaps = mapDerivedLapsForClient(normalizedActivityLaps);
  const segmentBoltAligned =
    hasSegmentLaps && workout.segmentExecutionStatus === "ALIGNED";
  const activityDerivedLaps =
    mappedDerivedLaps.length > 0 &&
    (!requiresSegmentLevel || !segmentBoltAligned)
      ? mappedDerivedLaps
      : [];

  const resolvedLapSource = hasSegmentLaps ? lapSource : null;

  const analysisWithoutScorecard = {
    hasActivityDetail,
    hasSegmentActuals,
    hasWorkSegmentActuals,
    analysisMode,
    requiresDetailForTargetAnalysis: requiresDetail,
    requiresPaceForPaceAnalysis: requiresPaceForPace,
    requiresSegmentLevelPaceForPace: requiresSegmentLevel,
    canJudgeTargetPace,
    lapSource: resolvedLapSource,
    workSegmentActual,
    workRepsOnTarget,
    completionOnlyMessage,
    paceForPaceError,
    executionHeadline: null,
    executionVerdict: null,
    phaseAwareLaps,
    activityMileLaps,
    activityDerivedLaps,
    hasRealPrescription,
  };

  const scorecard = computeWorkoutScorecard({
    workout,
    analysis: analysisWithoutScorecard,
    hasRealPrescription,
  });

  const executionHeadline = hasRealPrescription
    ? buildExecutionHeadline({
        scorecard,
        workRepsOnTarget,
        canJudgeTargetPace,
        completionOnlyMessage,
        workoutType: workout.workoutType,
        segments: workout.segments,
        workoutTargetLow: workout.targetPaceSecPerMile,
        workoutTargetHigh: workout.targetPaceSecPerMileHigh,
      })
    : completionOnlyMessage;

  const executionVerdict = buildWorkoutExecutionVerdict({
    scorecard,
    workRepsOnTarget,
    canJudgeTargetPace,
    analysisMode,
    workoutType: workout.workoutType,
    segments: workout.segments,
    targetPaceSecPerMile: workout.targetPaceSecPerMile,
    targetPaceSecPerMileHigh: workout.targetPaceSecPerMileHigh,
    actualAvgPaceSecPerMile: workout.actualAvgPaceSecPerMile,
    actualDistanceMeters: workout.actualDistanceMeters,
    actualDurationSeconds: workout.actualDurationSeconds,
    hasRealPrescription,
  });

  return {
    ...analysisWithoutScorecard,
    executionHeadline,
    executionVerdict,
    scorecard,
  };
}

/** Pace values used for target comparison in UI / coach feedback. */
export function resolveTargetComparisonPace(params: {
  analysis: WorkoutPerformanceAnalysis;
  workoutType: string;
  actualAvgPaceSecPerMile: number | null;
  paceDeltaSecPerMile: number | null;
  targetPaceSecPerMile: number | null;
  targetPaceSecPerMileHigh: number | null;
}): {
  actualPaceSecPerMile: number | null;
  paceDeltaSecPerMile: number | null;
  targetPaceSecPerMile: number | null;
  targetPaceSecPerMileHigh: number | null;
} {
  const { analysis } = params;
  if (!analysis.canJudgeTargetPace) {
    return {
      actualPaceSecPerMile: null,
      paceDeltaSecPerMile: null,
      targetPaceSecPerMile: params.targetPaceSecPerMile,
      targetPaceSecPerMileHigh: params.targetPaceSecPerMileHigh,
    };
  }

  if (
    analysis.requiresDetailForTargetAnalysis &&
    analysis.workSegmentActual?.actualPaceSecPerMile != null
  ) {
    return {
      actualPaceSecPerMile: analysis.workSegmentActual.actualPaceSecPerMile,
      paceDeltaSecPerMile: analysis.workSegmentActual.paceDeltaSecPerMile,
      targetPaceSecPerMile:
        analysis.workSegmentActual.targetPaceSecPerMile ?? params.targetPaceSecPerMile,
      targetPaceSecPerMileHigh:
        analysis.workSegmentActual.targetPaceSecPerMileHigh ??
        params.targetPaceSecPerMileHigh,
    };
  }

  if (analysis.requiresDetailForTargetAnalysis) {
    return {
      actualPaceSecPerMile: null,
      paceDeltaSecPerMile: null,
      targetPaceSecPerMile: params.targetPaceSecPerMile,
      targetPaceSecPerMileHigh: params.targetPaceSecPerMileHigh,
    };
  }

  if (analysis.workSegmentActual?.actualPaceSecPerMile != null) {
    return {
      actualPaceSecPerMile: analysis.workSegmentActual.actualPaceSecPerMile,
      paceDeltaSecPerMile: analysis.workSegmentActual.paceDeltaSecPerMile,
      targetPaceSecPerMile:
        analysis.workSegmentActual.targetPaceSecPerMile ?? params.targetPaceSecPerMile,
      targetPaceSecPerMileHigh:
        analysis.workSegmentActual.targetPaceSecPerMileHigh ??
        params.targetPaceSecPerMileHigh,
    };
  }

  return {
    actualPaceSecPerMile: params.actualAvgPaceSecPerMile,
    paceDeltaSecPerMile: params.paceDeltaSecPerMile,
    targetPaceSecPerMile: params.targetPaceSecPerMile,
    targetPaceSecPerMileHigh: params.targetPaceSecPerMileHigh,
  };
}
