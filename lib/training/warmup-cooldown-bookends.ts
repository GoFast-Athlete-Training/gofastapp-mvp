import type { WorkoutType } from "@prisma/client";
import type { WorkoutBodyV1, WorkoutBodyItem } from "@/lib/training/workout-body-types";

const DEFAULT_BOOKEND_MILES = 1;

function hasBookend(items: WorkoutBodyItem[], kind: "warmup" | "cooldown"): boolean {
  return items.some((i) => {
    if (i.kind !== "leg") return false;
    if (i.intensity === (kind === "warmup" ? "WARMUP" : "COOLDOWN")) return true;
    return kind === "warmup" ? /warmup/i.test(i.title) : /cooldown/i.test(i.title);
  });
}

/**
 * Attach default warmup/cooldown legs for structured run types when catalogue omitted bookends.
 * Easy skips both services.
 */
export function applyWarmupCooldownBookends(params: {
  body: WorkoutBodyV1;
  workoutType: WorkoutType;
  existingWarmupMiles?: number | null;
  existingCooldownMiles?: number | null;
}): WorkoutBodyV1 {
  if (params.workoutType === "Easy" || params.workoutType === "Race") {
    return params.body;
  }

  const items = [...params.body.items];
  const warmupM =
    params.existingWarmupMiles != null && params.existingWarmupMiles > 0
      ? params.existingWarmupMiles
      : DEFAULT_BOOKEND_MILES;
  const cooldownM =
    params.existingCooldownMiles != null && params.existingCooldownMiles > 0
      ? params.existingCooldownMiles
      : DEFAULT_BOOKEND_MILES;

  if (!hasBookend(items, "warmup") && warmupM > 0) {
    items.unshift({
      kind: "leg",
      title: "Warmup",
      durationType: "DISTANCE",
      durationValue: warmupM,
      distanceUnit: "miles",
      intensity: "WARMUP",
    });
  }
  if (!hasBookend(items, "cooldown") && cooldownM > 0) {
    items.push({
      kind: "leg",
      title: "Cooldown",
      durationType: "DISTANCE",
      durationValue: cooldownM,
      distanceUnit: "miles",
      intensity: "COOLDOWN",
    });
  }

  return { ...params.body, items };
}