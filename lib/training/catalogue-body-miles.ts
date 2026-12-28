import { parseWorkoutBody } from "@/lib/training/workout-body-parse";
import type { WorkoutBodyLeg, WorkoutBodyV1 } from "@/lib/training/workout-body-types";

function legMiles(leg: WorkoutBodyLeg): number {
  if (leg.useScheduleMiles || (leg.fractionOfSchedule != null && leg.fractionOfSchedule > 0)) {
    return 0;
  }
  if (leg.durationType === "TIME") return 0;
  if (leg.distanceUnit === "meters") return leg.durationValue / 1609.34;
  return Number.isFinite(leg.durationValue) ? leg.durationValue : 0;
}

export function estimateMilesFromWorkoutBody(json: unknown): number | null {
  const body = parseWorkoutBody(json);
  if (!body) return null;
  let total = 0;
  let sawSchedule = false;
  for (const item of body.items) {
    if (item.kind === "repeat") {
      const cycle = item.legs.reduce((sum, leg) => sum + legMiles(leg), 0);
      total += cycle * item.repeatCount;
      continue;
    }
    if (item.useScheduleMiles || (item.fractionOfSchedule != null && item.fractionOfSchedule > 0)) {
      sawSchedule = true;
      continue;
    }
    total += legMiles(item);
  }
  if (total <= 0) return sawSchedule ? null : null;
  return Math.round(total * 10) / 10;
}

export function workoutBodyHasBookends(json: unknown): boolean {
  const body = parseWorkoutBody(json);
  if (!body) return false;
  const titles = body.items
    .filter((i): i is Extract<typeof i, { kind: "leg" }> => i.kind === "leg")
    .map((i) => i.intensity ?? i.title);
  const wu = titles.some((t) => t === "WARMUP" || /warmup/i.test(String(t)));
  const cd = titles.some((t) => t === "COOLDOWN" || /cooldown/i.test(String(t)));
  return wu && cd;
}

export function workoutBodyHasRepeatOrSegments(json: unknown): boolean {
  const body = parseWorkoutBody(json);
  if (!body) return false;
  if (body.items.some((i) => i.kind === "repeat")) return true;
  const workLegs = body.items.filter(
    (i) => i.kind === "leg" && i.intensity !== "WARMUP" && i.intensity !== "COOLDOWN"
  );
  return workLegs.length > 1;
}

export function summarizeWorkoutBody(json: unknown): string[] {
  const body = parseWorkoutBody(json);
  if (!body) return [];
  const lines: string[] = [];
  for (const item of body.items) {
    if (item.kind === "repeat") {
      const bits = item.legs.map((leg) => formatLeg(leg));
      lines.push(`Repeat ×${item.repeatCount}: ${bits.join(" + ")}`);
      continue;
    }
    lines.push(formatLeg(item));
  }
  return lines;
}

function formatLeg(leg: WorkoutBodyLeg): string {
  if (leg.fractionOfSchedule != null && leg.fractionOfSchedule > 0) {
    return `${leg.title}: ${Math.round(leg.fractionOfSchedule * 100)}% of day`;
  }
  if (leg.useScheduleMiles) return `${leg.title}: schedule miles`;
  if (leg.durationType === "TIME") return `${leg.title}: ${leg.durationValue} min`;
  if (leg.distanceUnit === "meters") return `${leg.title}: ${Math.round(leg.durationValue)}m`;
  return `${leg.title}: ${Math.round(leg.durationValue * 100) / 100} mi`;
}

export function firstWorkPaceOffset(json: unknown): number | null {
  const body = parseWorkoutBody(json);
  if (!body) return null;
  const legs: WorkoutBodyLeg[] = [];
  for (const item of body.items) {
    if (item.kind === "repeat") legs.push(...item.legs);
    else legs.push(item);
  }
  for (const leg of legs) {
    if (leg.intensity === "WARMUP" || leg.intensity === "COOLDOWN") continue;
    if (leg.paceOffsetSecPerMile != null && Number.isFinite(leg.paceOffsetSecPerMile)) {
      return leg.paceOffsetSecPerMile;
    }
  }
  return null;
}

export function firstRepeatReps(body: WorkoutBodyV1 | null): { reps: number; meters: number } | null {
  if (!body) return null;
  const repeat = body.items.find((i) => i.kind === "repeat");
  if (!repeat || repeat.kind !== "repeat") return null;
  const work = repeat.legs[0];
  if (!work || work.distanceUnit !== "meters") return null;
  return { reps: repeat.repeatCount, meters: work.durationValue };
}
