import {
  tryParsePastedWorkoutText,
  type ParsedPasteWorkout,
} from "@/lib/training/parse-pasted-workout";
import { workoutShapeFromParsed } from "@/lib/training/workout-shape-service";
import { applyPacesToWorkoutShape } from "@/lib/training/workout-pace-service";
import {
  assembleWorkoutStepsFromPacedShape,
  normalizeAiSegmentsForAssembler,
} from "@/lib/training/workout-assembler";
import type { WorkoutBody } from "@/lib/training/workout-body-types";
import { pacedShapeToWorkoutBody } from "@/lib/training/paced-shape-to-workout-body";
import { materializeParsedPasteWorkoutSteps } from "@/lib/training/parse-pasted-workout";
import { workoutStepsToStampedWorkoutBody } from "@/lib/training/workout-steps-to-workout-body";
import type { WorkoutStep } from "@/lib/training/prescription";
import type { WorkoutShape } from "@/lib/training/workout-shape-service";

export function parsedPasteToWorkoutBody(
  parsed: ParsedPasteWorkout,
  fiveKPaceDisplay: string | null | undefined
): WorkoutBody {
  const shape = workoutShapeFromParsed(parsed);
  const paced = applyPacesToWorkoutShape(shape, { fiveKPaceDisplay });
  return pacedShapeToWorkoutBody(paced);
}

/** Standalone create: one work block, all segments on one stamp. */
export function parsedPasteToStampedWorkoutBody(
  parsed: ParsedPasteWorkout,
  fiveKPaceDisplay: string | null | undefined
): WorkoutBody {
  const steps = materializeParsedPasteWorkoutSteps(parsed, fiveKPaceDisplay);
  return workoutStepsToStampedWorkoutBody(steps);
}

export function parsedPasteToWorkoutSteps(
  parsed: ParsedPasteWorkout,
  fiveKPaceDisplay: string | null | undefined
): WorkoutStep[] {
  const shape = workoutShapeFromParsed(parsed);
  const paced = applyPacesToWorkoutShape(shape, { fiveKPaceDisplay });
  return assembleWorkoutStepsFromPacedShape(paced);
}

export function buildShapeFromPasteText(
  sourceText: string,
  workoutTypeHint = "Easy"
): WorkoutShape | null {
  const parsed = tryParsePastedWorkoutText(sourceText, workoutTypeHint);
  if (!parsed) return null;
  return workoutShapeFromParsed(parsed);
}

export function pacedShapeFromConfirmed(
  shape: WorkoutShape,
  fiveKPaceDisplay: string | null | undefined
) {
  return applyPacesToWorkoutShape(shape, { fiveKPaceDisplay });
}

export function workoutStepsFromAiWithNormalize(
  segments: WorkoutStep[],
  shape: WorkoutShape | null,
  fiveKPaceDisplay: string | null | undefined
): WorkoutStep[] {
  if (shape) {
    const paced = applyPacesToWorkoutShape(shape, { fiveKPaceDisplay });
    return assembleWorkoutStepsFromPacedShape(paced);
  }
  return normalizeAiSegmentsForAssembler(segments);
}
