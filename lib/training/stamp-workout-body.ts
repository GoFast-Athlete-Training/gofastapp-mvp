import {
  paceTargetFromSecondsPerMile,
  storedPaceSecondsKmToSecondsPerMile,
} from "@/lib/workout-generator/pace-calculator";
import type { WorkoutType } from "@prisma/client";
import type { AthletePaceAdjuster } from "@/lib/training/athlete-pace-adjuster";
import {
  buildPaceResolutionContext,
  resolveWorkoutSegmentPaceSecPerMile,
} from "@/lib/training/pace-key-resolver";
import { applyWarmupCooldownBookends } from "@/lib/training/warmup-cooldown-bookends";
import type {
  WorkoutBody,
  WorkoutBodySegment,
  WorkoutBodyWorkBlock,
} from "@/lib/training/workout-body-types";

function isBookendSegment(seg: WorkoutBodySegment): boolean {
  return (
    seg.intensity === "WARMUP" ||
    seg.intensity === "COOLDOWN" ||
    /warmup|cooldown/i.test(seg.title)
  );
}

function stampSegmentPaceBand(
  seg: WorkoutBodySegment,
  ctx: ReturnType<typeof buildPaceResolutionContext>
): WorkoutBodySegment {
  if (isBookendSegment(seg)) {
    const { paceOffset: _o, goalRacePace: _g, ...rest } = seg;
    return rest;
  }
  const center = resolveWorkoutSegmentPaceSecPerMile({ segment: seg, ctx });
  if (center == null) {
    const { paceOffset: _o, goalRacePace: _g, ...rest } = seg;
    return rest;
  }
  const band = paceTargetFromSecondsPerMile(center);
  const paceSecPerMileLow = Math.round(
    storedPaceSecondsKmToSecondsPerMile(band.valueLow, 2)
  );
  const paceSecPerMileHigh = Math.round(
    storedPaceSecondsKmToSecondsPerMile(band.valueHigh, 2)
  );
  const { paceOffset: _o, goalRacePace: _g, ...rest } = seg;
  return {
    ...rest,
    paceSecPerMileLow: Math.min(paceSecPerMileLow, paceSecPerMileHigh),
    paceSecPerMileHigh: Math.max(paceSecPerMileLow, paceSecPerMileHigh),
  };
}

function stampBlock(
  block: WorkoutBodyWorkBlock,
  ctx: ReturnType<typeof buildPaceResolutionContext>
): WorkoutBodyWorkBlock {
  return {
    ...block,
    segments: block.segments.map((s) => stampSegmentPaceBand(s, ctx)),
  };
}

/** Planned / built body: bookends + athlete pace bands on segments (no paceOffset). */
export function stampWorkoutBodyForPrescription(params: {
  body: WorkoutBody;
  workoutType: string; // catalogue / plan WorkoutType
  scheduleMiles: number;
  anchorSecondsPerMile: number;
  racePaceSecondsPerMile?: number | null;
  paceAdjuster?: AthletePaceAdjuster | null;
  presetPaceNudgeSecPerMile?: number | null;
}): WorkoutBody {
  void params.scheduleMiles;
  const workoutType = params.workoutType as WorkoutType;
  const ctx = buildPaceResolutionContext({
    anchorSecondsPerMile: params.anchorSecondsPerMile,
    racePaceSecondsPerMile: params.racePaceSecondsPerMile ?? null,
    workoutType,
    paceAdjuster: params.paceAdjuster ?? null,
    presetNudgeSecPerMile: params.presetPaceNudgeSecPerMile ?? 0,
  });
  const bookended = applyWarmupCooldownBookends({
    body: params.body,
    workoutType,
  });
  return {
    workBlocks: bookended.workBlocks.map((b) => stampBlock(b, ctx)),
  };
}