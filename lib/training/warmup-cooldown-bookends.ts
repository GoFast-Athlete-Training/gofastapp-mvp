import type { WorkoutType } from "@prisma/client";
import type { WorkoutBody, WorkoutBodySegment } from "@/lib/training/workout-body-types";

const DEFAULT_BOOKEND_MILES = 1;

function hasBookend(body: WorkoutBody, kind: "warmup" | "cooldown"): boolean {
  for (const block of body.workBlocks) {
    for (const seg of block.segments) {
      if (seg.intensity === (kind === "warmup" ? "WARMUP" : "COOLDOWN")) return true;
      if (kind === "warmup" ? /warmup/i.test(seg.title) : /cooldown/i.test(seg.title)) {
        return true;
      }
    }
  }
  return false;
}

function bookendBlock(
  title: "Warmup" | "Cooldown",
  miles: number,
  intensity: WorkoutBodySegment["intensity"]
) {
  const segment: WorkoutBodySegment = {
    title,
    durationType: "DISTANCE",
    durationValue: miles,
    distanceUnit: "miles",
    intensity,
  };
  return {
    title,
    segments: [segment],
    repeatCount: 1,
  };
}

/**
 * Attach default warmup/cooldown WorkBlocks for structured run types when catalogue omitted bookends.
 * Easy skips both services.
 */
export function applyWarmupCooldownBookends(params: {
  body: WorkoutBody;
  workoutType: WorkoutType;
  existingWarmupMiles?: number | null;
  existingCooldownMiles?: number | null;
}): WorkoutBody {
  if (params.workoutType === "Easy" || params.workoutType === "Race") {
    return params.body;
  }

  const workBlocks = [...params.body.workBlocks];
  const warmupM =
    params.existingWarmupMiles != null && params.existingWarmupMiles > 0
      ? params.existingWarmupMiles
      : DEFAULT_BOOKEND_MILES;
  const cooldownM =
    params.existingCooldownMiles != null && params.existingCooldownMiles > 0
      ? params.existingCooldownMiles
      : DEFAULT_BOOKEND_MILES;

  if (!hasBookend(params.body, "warmup") && warmupM > 0) {
    workBlocks.unshift(bookendBlock("Warmup", warmupM, "WARMUP"));
  }
  if (!hasBookend(params.body, "cooldown") && cooldownM > 0) {
    workBlocks.push(bookendBlock("Cooldown", cooldownM, "COOLDOWN"));
  }

  return { workBlocks };
}