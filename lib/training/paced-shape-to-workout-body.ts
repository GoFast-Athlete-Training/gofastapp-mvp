import { storedPaceSecondsKmToSecondsPerMile } from "@/lib/workout-generator/pace-calculator";
import type {
  WorkoutBody,
  WorkoutBodySegment,
  WorkoutBodyWorkBlock,
  WorkoutLegIntensity,
} from "@/lib/training/workout-body-types";
import type { PacedShapeStep, PacedWorkoutShape } from "@/lib/training/workout-pace-service";

function intensityForStep(step: PacedShapeStep, title: string): WorkoutLegIntensity {
  if (step.kind === "rest") return "RECOVERY";
  const t = title.toLowerCase();
  if (t.includes("warm")) return "WARMUP";
  if (t.includes("cool")) return "COOLDOWN";
  if (t.includes("recovery") || t.includes("jog")) return "RECOVERY";
  return "ACTIVE";
}

function pacedStepToBodySegment(step: PacedShapeStep): WorkoutBodySegment {
  const title = step.kind === "rest" ? step.title || "Recovery" : step.title;
  const seg: WorkoutBodySegment = {
    title,
    durationType: step.durationType,
    durationValue: step.durationValue,
    intensity: intensityForStep(step, title),
  };
  if (step.kind === "effort" && step.paceValueLow != null) {
    const lowMi = Math.round(
      storedPaceSecondsKmToSecondsPerMile(
        Math.min(step.paceValueLow, step.paceValueHigh ?? step.paceValueLow),
        2
      )
    );
    const highMi = Math.round(
      storedPaceSecondsKmToSecondsPerMile(
        Math.max(step.paceValueLow, step.paceValueHigh ?? step.paceValueLow),
        2
      )
    );
    seg.paceSecPerMileLow = Math.min(lowMi, highMi);
    seg.paceSecPerMileHigh = Math.max(lowMi, highMi);
  }
  return seg;
}

export function pacedShapeToWorkoutBody(shape: PacedWorkoutShape): WorkoutBody {
  const workBlocks: WorkoutBodyWorkBlock[] = [];
  for (const piece of shape.pieces) {
    if (piece.kind === "bookend") {
      workBlocks.push({
        title: piece.title,
        repeatCount: 1,
        segments: [
          {
            title: piece.title,
            durationType: piece.durationType,
            durationValue: piece.durationValue,
            distanceUnit: "miles",
            intensity:
              piece.title.toLowerCase().includes("warm") ? "WARMUP" : "COOLDOWN",
          },
        ],
      });
      continue;
    }
    const segments = piece.steps.map(pacedStepToBodySegment);
    const stepsEndWithRest =
      piece.steps.length > 0 && piece.steps[piece.steps.length - 1]!.kind === "rest";
    if (piece.betweenRepRest && segments.length >= 1 && !stepsEndWithRest) {
      segments.push({
        title: "Recovery",
        durationType: piece.betweenRepRest.durationType,
        durationValue: piece.betweenRepRest.durationValue,
        distanceUnit:
          piece.betweenRepRest.durationType === "DISTANCE" ? "miles" : undefined,
        intensity: "RECOVERY",
      });
    }
    const pieceBlockTitle =
      "blockTitle" in piece && typeof piece.blockTitle === "string"
        ? piece.blockTitle.trim()
        : "";
    const blockTitle =
      pieceBlockTitle ||
      (piece.repeatCount > 1 ? "Work" : segments[0]?.title?.trim() || "Work");
    workBlocks.push({
      title: blockTitle,
      repeatCount: Math.max(1, piece.repeatCount),
      segments,
    });
  }
  return { workBlocks };
}