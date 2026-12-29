import type { workout_catalogue } from "@prisma/client";
import { paceTargetFromSecondsPerMile } from "@/lib/workout-generator/pace-calculator";
import {
  buildPaceResolutionContext,
  resolveWorkoutSegmentPaceSecPerMile,
} from "@/lib/training/pace-key-resolver";
import type { AthletePaceAdjuster } from "@/lib/training/athlete-pace-adjuster";
import type { WorkoutStep } from "@/lib/training/prescription";
import type { WorkoutBody, WorkoutBodySegment } from "@/lib/training/workout-body-types";
import { workoutBodyFromJsonField } from "@/lib/training/workout-body-parse";
import { applyWarmupCooldownBookends } from "@/lib/training/warmup-cooldown-bookends";

function round(n: number, d: number): number {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

function targetsOrOpen(paceSecPerMile: number | null): Pick<WorkoutStep, "targets"> | object {
  if (paceSecPerMile == null) return {};
  return { targets: [paceTargetFromSecondsPerMile(paceSecPerMile)] };
}

function openBookend(): Pick<WorkoutStep, "targets"> | object {
  return {};
}

function isBookendSegment(seg: WorkoutBodySegment): boolean {
  return (
    seg.intensity === "WARMUP" ||
    seg.intensity === "COOLDOWN" ||
    /warmup|cooldown/i.test(seg.title)
  );
}

function segmentDistanceMiles(seg: WorkoutBodySegment): number {
  if (seg.durationType === "TIME") return 0;
  if (seg.distanceUnit === "meters") return round(seg.durationValue / 1609.34, 3);
  return round(seg.durationValue, 2);
}

function durationValueForStep(seg: WorkoutBodySegment, miles: number): number {
  if (seg.durationType === "TIME") return seg.durationValue;
  if (seg.distanceUnit === "meters") return seg.durationValue;
  return miles;
}

function segmentToStep(
  seg: WorkoutBodySegment,
  ctx: ReturnType<typeof buildPaceResolutionContext>,
  scheduleMiles: number,
  stepOrder: number,
  repeatCount?: number
): WorkoutStep {
  const bookend = isBookendSegment(seg);
  const miles = segmentDistanceMiles(seg);
  const pace = bookend
    ? null
    : resolveWorkoutSegmentPaceSecPerMile({ segment: seg, ctx });
  const hrTargets =
    !bookend && seg.hrTargetBpm != null && Number.isFinite(seg.hrTargetBpm)
      ? [{ type: "HEART_RATE" as const, valueLow: seg.hrTargetBpm, valueHigh: seg.hrTargetBpm }]
      : [];
  const paceTargets = bookend
    ? []
    : ((targetsOrOpen(pace) as Pick<WorkoutStep, "targets">).targets ?? []);
  const targets = [...paceTargets, ...hrTargets];
  return {
    stepOrder,
    title: seg.title,
    intensity: seg.intensity,
    durationType: seg.durationType,
    durationValue: durationValueForStep(seg, miles),
    ...(targets.length > 0 ? { targets } : bookend ? openBookend() : {}),
    ...(repeatCount != null && repeatCount > 1 ? { repeatCount } : {}),
  };
}

function expandRepeatToSteps(
  repeatCount: number,
  segments: WorkoutBodySegment[],
  ctx: ReturnType<typeof buildPaceResolutionContext>,
  scheduleMiles: number
): WorkoutStep[] {
  if (segments.length === 2) {
    const work = segmentToStep(segments[0]!, ctx, scheduleMiles, 1, repeatCount);
    const recovery = segmentToStep(segments[1]!, ctx, scheduleMiles, 2);
    return [work, recovery];
  }

  if (segments.length === 1) {
    return [segmentToStep(segments[0]!, ctx, scheduleMiles, 1, repeatCount)];
  }

  const out: WorkoutStep[] = [];
  let order = 1;
  for (let c = 0; c < repeatCount; c++) {
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i]!;
      const lastCycle = c === repeatCount - 1;
      const trailingRecovery =
        i === segments.length - 1 &&
        (seg.intensity === "RECOVERY" || /recovery/i.test(seg.title));
      if (lastCycle && trailingRecovery) continue;
      out.push(segmentToStep(seg, ctx, scheduleMiles, order++));
    }
  }
  return out;
}

export function resolveCatalogueWorkoutBody(
  entry: Pick<workout_catalogue, "workoutBody"> & Partial<workout_catalogue>
): WorkoutBody | null {
  return workoutBodyFromJsonField(entry.workoutBody);
}

export function prescribeFromWorkoutBody(params: {
  entry: Pick<workout_catalogue, "workoutType">;
  body: WorkoutBody;
  scheduleMiles: number;
  anchorSecondsPerMile: number;
  racePaceSecondsPerMile?: number | null;
  paceAdjuster?: AthletePaceAdjuster | null;
  presetPaceNudgeSecPerMile?: number | null;
}): WorkoutStep[] {
  const ctx = buildPaceResolutionContext({
    anchorSecondsPerMile: params.anchorSecondsPerMile,
    racePaceSecondsPerMile: params.racePaceSecondsPerMile ?? null,
    workoutType: params.entry.workoutType,
    paceAdjuster: params.paceAdjuster ?? null,
    presetNudgeSecPerMile: params.presetPaceNudgeSecPerMile ?? 0,
  });

  const bookended = applyWarmupCooldownBookends({
    body: params.body,
    workoutType: params.entry.workoutType,
  });

  const steps: WorkoutStep[] = [];
  let order = 1;
  for (const block of bookended.workBlocks) {
    const chunk = expandRepeatToSteps(
      block.repeatCount,
      block.segments,
      ctx,
      params.scheduleMiles
    );
    for (const s of chunk) {
      steps.push({ ...s, stepOrder: order++ });
    }
  }
  return steps;
}