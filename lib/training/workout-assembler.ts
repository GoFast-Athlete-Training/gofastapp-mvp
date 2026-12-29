/**
 * workoutassembler — paced shape → API workout steps (one repeat block, not per-step repeatCount).
 */

import type { WorkoutStep } from "@/lib/training/prescription";
import { normalizePairedRepeatCounts } from "@/lib/training/segment-canonicalize";
import type { PacedWorkoutShape, PacedShapeStep } from "@/lib/training/workout-pace-service";

function targetsFromPacedStep(step: PacedShapeStep): WorkoutStep["targets"] {
  if (step.kind === "rest") return undefined;
  if (step.paceValueLow == null && step.paceValueHigh == null) return undefined;
  const low = step.paceValueLow ?? step.paceValueHigh!;
  const high = step.paceValueHigh ?? low;
  return [{ type: "PACE", valueLow: Math.min(low, high), valueHigh: Math.max(low, high) }];
}

function stepToWorkoutStep(step: PacedShapeStep, stepOrder: number, title?: string): WorkoutStep {
  return {
    stepOrder,
    title: title ?? (step.kind === "rest" ? "Recovery" : step.title),
    durationType: step.durationType,
    durationValue: step.durationValue,
    repeatCount: 1,
    targets: targetsFromPacedStep(step),
  };
}

/**
 * Build workout segments from a paced shape. Multi-step repeats materialize as flat cycles
 * so groupSegmentsInDisplayOrder collapses them into one Repeat N× card.
 */
export function assembleWorkoutStepsFromPacedShape(shape: PacedWorkoutShape): WorkoutStep[] {
  const out: WorkoutStep[] = [];
  let stepOrder = 1;

  for (const piece of shape.pieces) {
    if (piece.kind === "bookend") {
      out.push({
        stepOrder: stepOrder++,
        title: piece.title,
        durationType: piece.durationType,
        durationValue: piece.durationValue,
        repeatCount: 1,
      });
      continue;
    }

    const { repeatCount, steps } = piece;
    if (repeatCount > 1 && steps.length >= 1) {
      const blockStart = stepOrder;
      for (const step of steps) {
        out.push(stepToWorkoutStep(step, stepOrder++));
      }
      const first = out.find((row) => row.stepOrder === blockStart);
      if (first) first.repeatCount = repeatCount;
      continue;
    }

    for (let r = 0; r < repeatCount; r++) {
      for (const step of steps) {
        out.push(stepToWorkoutStep(step, stepOrder++));
      }
    }
  }

  return out;
}

/** API / AI segments may use plain `string` for durationType before editor hydration. */
export type AiSegmentLike = {
  stepOrder: number;
  title: string;
  durationType: string;
  durationValue: number;
  targets?: WorkoutStep["targets"];
  repeatCount?: number;
  recoveryDurationType?: string | null;
  recoveryDurationValue?: number | null;
};

/** Fold dual repeatCount pairs (any matching TIME/DISTANCE leg durations) → flat cycle rows. */
export function normalizeAiSegmentsForAssembler(segments: AiSegmentLike[]): WorkoutStep[] {
  return normalizePairedRepeatCounts(
    segments.map((seg) => ({
      stepOrder: seg.stepOrder,
      title: seg.title,
      durationType: seg.durationType === "TIME" ? "TIME" : "DISTANCE",
      durationValue: seg.durationValue,
      targets: seg.targets,
      repeatCount: seg.repeatCount,
      recoveryDurationType: seg.recoveryDurationType,
      recoveryDurationValue: seg.recoveryDurationValue,
    }))
  );
}
