/**
 * Server-side workout segment canonicalization — single write/execute path.
 * Repairs dual repeatCount rows, preserves flat multi-step cycles for Garmin grouping.
 */

import type { WorkoutStep } from "@/lib/training/prescription";
import {
  collapseFlatSegmentsForEditor,
  expandSegmentsForGarminPush,
  groupSegmentsInDisplayOrder,
  isMultiStepRepeatGroup,
  isRecoveryTitle,
  type SegmentLike,
} from "@/lib/training/segment-summary";

export type SegmentCanonicalizeInput = Pick<
  WorkoutStep,
  | "stepOrder"
  | "title"
  | "intensity"
  | "durationType"
  | "durationValue"
  | "targets"
  | "repeatCount"
  | "recoveryDurationType"
  | "recoveryDurationValue"
> & {
  notes?: string | null;
};

export type SegmentValidationIssue = {
  code: "dual_repeat_block" | "orphan_repeat" | "step_order";
  message: string;
  stepOrder?: number;
};

const STEP_INTENSITIES = new Set(["WARMUP", "COOLDOWN", "ACTIVE", "RECOVERY", "INTERVAL"]);

function stepIntensity(raw: string | null | undefined): WorkoutStep["intensity"] {
  if (raw == null) return null;
  const v = raw.toUpperCase();
  return STEP_INTENSITIES.has(v) ? (v as NonNullable<WorkoutStep["intensity"]>) : null;
}

function toWorkoutStep(seg: SegmentCanonicalizeInput, stepOrder: number): WorkoutStep {
  return {
    stepOrder,
    title: seg.title,
    intensity: seg.intensity ?? null,
    durationType: seg.durationType === "TIME" ? "TIME" : "DISTANCE",
    durationValue: seg.durationValue,
    targets: seg.targets,
    repeatCount: seg.repeatCount != null && seg.repeatCount > 1 ? seg.repeatCount : undefined,
    recoveryDurationType: seg.recoveryDurationType ?? null,
    recoveryDurationValue: seg.recoveryDurationValue ?? null,
  };
}

function sortedSteps(steps: SegmentCanonicalizeInput[]): SegmentCanonicalizeInput[] {
  return [...steps].sort(
    (a, b) => (a.stepOrder ?? 0) - (b.stepOrder ?? 0)
  );
}

/**
 * Adjacent legs with the same repeatCount (>1) and no inline recovery — expand to
 * flat alternating rows (fixes AI/coach dual-repeat blocks).
 */
export function normalizePairedRepeatCounts(
  steps: SegmentCanonicalizeInput[]
): WorkoutStep[] {
  const sorted = sortedSteps(steps);
  const out: WorkoutStep[] = [];
  let i = 0;

  while (i < sorted.length) {
    const a = sorted[i]!;
    const b = sorted[i + 1];
    const repsA = a.repeatCount ?? 1;
    const repsB = b?.repeatCount ?? 1;

    const paired =
    b &&
    repsA > 1 &&
    repsB > 1 &&
    repsA === repsB &&
    a.durationType === b.durationType &&
    !a.recoveryDurationType &&
    !b.recoveryDurationType &&
    !isRecoveryTitle(a.title ?? "");

    if (paired) {
      const workA = toWorkoutStep(a, 0);
      const workB = toWorkoutStep(b!, 0);
      for (let r = 0; r < repsA; r++) {
        out.push({ ...workA, stepOrder: out.length + 1, repeatCount: undefined });
        out.push({ ...workB, stepOrder: out.length + 1, repeatCount: undefined });
      }
      i += 2;
      continue;
    }

    out.push(toWorkoutStep(a, out.length + 1));
    i += 1;
  }

  return out;
}

function asSegmentLike(step: WorkoutStep, index: number): SegmentLike {
  return {
    stepOrder: step.stepOrder ?? index + 1,
    title: step.title,
    intensity: step.intensity ?? null,
    durationType: step.durationType,
    durationValue: step.durationValue,
    repeatCount: step.repeatCount ?? null,
    targets: step.targets,
    recoveryDurationType: step.recoveryDurationType,
    recoveryDurationValue: step.recoveryDurationValue,
  };
}

/** Keep flat multi-step cycles; collapse distance-style flat rep+recovery pairs only. */
function collapseWhenSafe(steps: WorkoutStep[]): WorkoutStep[] {
  const likes = steps.map((s, i) => asSegmentLike(s, i));
  const groups = groupSegmentsInDisplayOrder(likes);
  if (groups.some((g) => isMultiStepRepeatGroup(g))) {
    const collapsed = collapseFlatSegmentsForEditor(
      likes.map((s, i) => ({
        ...s,
        id: `canon-${i}`,
      }))
    );
    return collapsed.map((row, i) =>
      toWorkoutStep(
        {
          stepOrder: i + 1,
          title: row.title ?? "Segment",
          intensity: stepIntensity(row.intensity),
          durationType: row.durationType === "TIME" ? "TIME" : "DISTANCE",
          durationValue: row.durationValue,
          targets: row.targets as WorkoutStep["targets"],
          repeatCount: row.repeatCount ?? undefined,
          recoveryDurationType: row.recoveryDurationType ?? null,
          recoveryDurationValue: row.recoveryDurationValue ?? null,
        },
        i + 1
      )
    );
  }

  const collapsed = collapseFlatSegmentsForEditor(
    likes.map((s, i) => ({
      ...s,
      id: `canon-${i}`,
    }))
  );

  return collapsed.map((row, i) =>
    toWorkoutStep(
      {
        stepOrder: i + 1,
        title: row.title ?? "Segment",
        intensity: stepIntensity(row.intensity),
        durationType: row.durationType === "TIME" ? "TIME" : "DISTANCE",
        durationValue: row.durationValue,
        targets: row.targets as WorkoutStep["targets"],
        repeatCount: row.repeatCount ?? undefined,
        recoveryDurationType: row.recoveryDurationType ?? null,
        recoveryDurationValue: row.recoveryDurationValue ?? null,
      },
      i + 1
    )
  );
}

export type CanonicalizeSegmentsOptions = {
  /** CSV import: persist rows exactly as sent (step order + fields only). */
  verbatim?: boolean;
};

/** Canonical rows for persist (idempotent on valid collapsed distance repeats). */
export function canonicalizeSegmentsForPersist(
  steps: SegmentCanonicalizeInput[],
  options?: CanonicalizeSegmentsOptions
): WorkoutStep[] {
  if (!steps.length) return [];
  if (options?.verbatim) {
    const sorted = sortedSteps(steps);
    return sorted.map((s, i) => toWorkoutStep(s, i + 1));
  }
  const expanded = normalizePairedRepeatCounts(steps);
  return collapseWhenSafe(expanded);
}

export function validateSegmentsForExecution(
  steps: SegmentCanonicalizeInput[]
): { ok: true } | { ok: false; issues: SegmentValidationIssue[] } {
  const sorted = sortedSteps(steps);
  const issues: SegmentValidationIssue[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const order = sorted[i]!.stepOrder ?? i + 1;
    if (order !== i + 1) {
      issues.push({
        code: "step_order",
        message: `Expected stepOrder ${i + 1}, got ${order}`,
        stepOrder: order,
      });
    }
  }

  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]!;
    const b = sorted[i + 1];
    const repsA = a.repeatCount ?? 1;
    const repsB = b?.repeatCount ?? 1;
    if (
      b &&
      repsA > 1 &&
      repsB > 1 &&
      repsA === repsB &&
      !a.recoveryDurationType &&
      !b.recoveryDurationType
    ) {
      issues.push({
        code: "dual_repeat_block",
        message: `Steps ${a.stepOrder ?? i + 1} and ${b.stepOrder ?? i + 2} each repeat ${repsA}× — use one nested block or flat alternating rows`,
        stepOrder: a.stepOrder ?? i + 1,
      });
    }
  }

  for (const seg of sorted) {
    const reps = seg.repeatCount ?? 1;
    if (reps > 1 && isRecoveryTitle(seg.title ?? "") && !seg.recoveryDurationType) {
      issues.push({
        code: "orphan_repeat",
        message: `Recovery row "${seg.title}" must not carry repeatCount alone`,
        stepOrder: seg.stepOrder,
      });
    }
  }

  if (issues.length > 0) return { ok: false, issues };
  return { ok: true };
}

/** Garmin push: repair legacy dual-repeat rows, then validate. */
export function workoutStepsToPrescribeInput(
  steps: WorkoutStep[]
): Array<SegmentCanonicalizeInput & { notes: null }> {
  return steps.map((s) => ({
    stepOrder: s.stepOrder,
    title: s.title,
    intensity: s.intensity ?? null,
    durationType: s.durationType,
    durationValue: s.durationValue,
    targets: s.targets,
    repeatCount: s.repeatCount,
    notes: null,
    recoveryDurationType: s.recoveryDurationType ?? null,
    recoveryDurationValue: s.recoveryDurationValue ?? null,
  }));
}

export function canonicalizeSegmentsForGarminPush(
  steps: SegmentCanonicalizeInput[]
): WorkoutStep[] {
  const canon = canonicalizeSegmentsForPersist(steps);
  const validation = validateSegmentsForExecution(canon);
  if (!validation.ok) {
    console.warn(
      "[segment-canonicalize] Garmin push after canonicalize:",
      validation.issues.map((x) => x.message).join("; ")
    );
  }
  return canon;
}

/** Flat multi-step cycles → collapsed rows before expandSegmentsForGarminPush. */
/** Multi-step flat cycles stay flat through expandSegmentsForGarminPush (do not collapse to repeatCount on leg 1). */
export function collapseMultiStepFlatForGarmin<T extends SegmentLike>(segments: T[]): T[] {
  return segments;
}

export function segmentsExpandedForGarminPush<T extends SegmentLike & { id?: string; workoutId?: string }>(
  steps: SegmentCanonicalizeInput[],
  workoutId: string
): Array<T & { stepOrder: number; repeatCount?: number | null }> {
  const canon = canonicalizeSegmentsForGarminPush(steps);
  const withIds = canon.map((s, index) => ({
    ...s,
    id: `garmin-${index}`,
    workoutId,
  })) as T[];
  const collapsed = collapseMultiStepFlatForGarmin(withIds);
  return expandSegmentsForGarminPush(collapsed);
}