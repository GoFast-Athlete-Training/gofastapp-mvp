import { parseWorkoutBody } from "@/lib/training/workout-body-parse";
import type { WorkoutBody, WorkoutBodySegment } from "@/lib/training/workout-body-types";

function segmentMiles(seg: WorkoutBodySegment): number {
  if (seg.durationType === "TIME") return 0;
  if (seg.distanceUnit === "meters") return seg.durationValue / 1609.34;
  return Number.isFinite(seg.durationValue) ? seg.durationValue : 0;
}

export function estimateMilesFromWorkoutBody(json: unknown): number | null {
  const body = parseWorkoutBody(json);
  if (!body) return null;
  let total = 0;
  for (const block of body.workBlocks) {
    const cycle = block.segments.reduce((sum, seg) => sum + segmentMiles(seg), 0);
    total += cycle * block.repeatCount;
  }
  if (total <= 0) return null;
  return Math.round(total * 10) / 10;
}

export function workoutBodyHasBookends(json: unknown): boolean {
  const body = parseWorkoutBody(json);
  if (!body) return false;
  let wu = false;
  let cd = false;
  for (const block of body.workBlocks) {
    for (const seg of block.segments) {
      if (seg.intensity === "WARMUP" || /warmup/i.test(seg.title)) wu = true;
      if (seg.intensity === "COOLDOWN" || /cooldown/i.test(seg.title)) cd = true;
    }
  }
  return wu && cd;
}

export function workoutBodyHasRepeatOrSegments(json: unknown): boolean {
  const body = parseWorkoutBody(json);
  if (!body) return false;
  if (body.workBlocks.some((b) => b.repeatCount > 1 || b.segments.length > 1)) return true;
  const workSegs = body.workBlocks.flatMap((b) =>
    b.segments.filter((s) => s.intensity !== "WARMUP" && s.intensity !== "COOLDOWN")
  );
  return workSegs.length > 1;
}

export function summarizeWorkoutBody(json: unknown): string[] {
  const body = parseWorkoutBody(json);
  if (!body) return [];
  const lines: string[] = [];
  for (const block of body.workBlocks) {
    const bits = block.segments.map((seg) => formatSegment(seg));
    if (block.repeatCount > 1) {
      lines.push(`${block.title} ×${block.repeatCount}: ${bits.join(" + ")}`);
    } else if (block.segments.length > 1) {
      lines.push(`${block.title}: ${bits.join(" + ")}`);
    } else {
      lines.push(bits[0] ?? block.title);
    }
  }
  return lines;
}

function formatPaceBand(seg: WorkoutBodySegment): string | null {
  const low = seg.paceSecPerMileLow;
  const high = seg.paceSecPerMileHigh;
  if (low == null || high == null) return null;
  const fmt = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = String(sec % 60).padStart(2, "0");
    return `${m}:${s}`;
  };
  return `${fmt(Math.min(low, high))}–${fmt(Math.max(low, high))}`;
}

function formatSegment(seg: WorkoutBodySegment): string {
  const band = formatPaceBand(seg);
  let base: string;
  if (seg.goalRacePace) base = `${seg.title}: goal race pace`;
  else if (seg.durationType === "TIME") base = `${seg.title}: ${seg.durationValue} min`;
  else if (seg.distanceUnit === "meters")
    base = `${seg.title}: ${Math.round(seg.durationValue)} m`;
  else base = `${seg.title}: ${Math.round(seg.durationValue * 100) / 100} mi`;
  return band ? `${base} @ ${band}` : base;
}

export function firstWorkPaceOffset(json: unknown): number | null {
  const body = parseWorkoutBody(json);
  if (!body) return null;
  for (const block of body.workBlocks) {
    for (const seg of block.segments) {
      if (seg.intensity === "WARMUP" || seg.intensity === "COOLDOWN") continue;
      if (seg.goalRacePace) return 0;
      if (seg.paceOffset != null && Number.isFinite(seg.paceOffset)) {
        return seg.paceOffset;
      }
    }
  }
  return null;
}

export function firstRepeatReps(body: WorkoutBody | null): { reps: number; meters: number } | null {
  if (!body) return null;
  for (const block of body.workBlocks) {
    if (block.repeatCount < 2) continue;
    const work = block.segments[0];
    if (!work || work.distanceUnit !== "meters") continue;
    return { reps: block.repeatCount, meters: work.durationValue };
  }
  return null;
}