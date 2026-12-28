import type { workout_catalogue } from "@prisma/client";
import { paceTargetFromSecondsPerMile } from "@/lib/workout-generator/pace-calculator";
import {
  buildPaceResolutionContext,
  resolveCataloguePaceSecPerMile,
} from "@/lib/training/pace-key-resolver";
import type { AthletePaceAdjuster } from "@/lib/training/athlete-pace-adjuster";
import type { WorkoutStep } from "@/lib/training/prescription";
import type { WorkoutBodyLeg, WorkoutBodyV1 } from "@/lib/training/workout-body-types";
import { isMarathonPaceKey } from "@/lib/training/workout-body-types";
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

function isBookendLeg(leg: WorkoutBodyLeg): boolean {
  return (
    leg.intensity === "WARMUP" ||
    leg.intensity === "COOLDOWN" ||
    /warmup|cooldown/i.test(leg.title)
  );
}

function resolvedLegMiles(
  leg: WorkoutBodyLeg,
  scheduleMiles: number,
  remainderMiles: number
): number {
  if (leg.fractionOfSchedule != null && leg.fractionOfSchedule > 0) {
    return Math.max(0, round(scheduleMiles * leg.fractionOfSchedule, 2));
  }
  if (leg.useScheduleMiles) return Math.max(0, round(remainderMiles, 2));
  if (leg.scaleToScheduleRemainder) {
    return Math.max(0, round(Math.min(leg.durationValue, remainderMiles), 2));
  }
  if (leg.distanceUnit === "meters") return round(leg.durationValue / 1609.34, 3);
  if (leg.durationType === "TIME") return 0;
  return round(leg.durationValue, 2);
}

function durationValueForStep(leg: WorkoutBodyLeg, miles: number): number {
  if (leg.durationType === "TIME") return leg.durationValue;
  if (
    leg.distanceUnit === "meters" &&
    !leg.useScheduleMiles &&
    !leg.scaleToScheduleRemainder &&
    leg.fractionOfSchedule == null
  ) {
    return leg.durationValue;
  }
  return miles;
}

function legToStep(
  leg: WorkoutBodyLeg,
  ctx: ReturnType<typeof buildPaceResolutionContext>,
  scheduleMiles: number,
  remainderMiles: number,
  stepOrder: number,
  repeatCount?: number
): WorkoutStep {
  const bookend = isBookendLeg(leg);
  const miles = resolvedLegMiles(leg, scheduleMiles, remainderMiles);
  const pace = bookend
    ? null
    : resolveCataloguePaceSecPerMile({
        paceKey: isMarathonPaceKey(leg.paceKey) ? "marathonPace" : (leg.paceKey ?? null),
        legacyOffsetSecPerMile: leg.paceOffsetSecPerMile,
        ctx,
      });
  const hrTargets =
    !bookend &&
    (leg.intendedHRBpmLow != null || leg.intendedHRBpmHigh != null)
      ? [
          {
            type: "HEART_RATE",
            ...(leg.intendedHRBpmLow != null ? { valueLow: leg.intendedHRBpmLow } : {}),
            ...(leg.intendedHRBpmHigh != null ? { valueHigh: leg.intendedHRBpmHigh } : {}),
          },
        ]
      : [];
  const paceTargets = bookend ? [] : (targetsOrOpen(pace) as Pick<WorkoutStep, "targets">).targets ?? [];
  const targets = [...paceTargets, ...hrTargets];
  return {
    stepOrder,
    title: leg.title,
    intensity: leg.intensity,
    durationType: leg.durationType,
    durationValue: durationValueForStep(leg, miles),
    ...(targets.length > 0 ? { targets } : bookend ? openBookend() : {}),
    ...(repeatCount != null && repeatCount > 1 ? { repeatCount } : {}),
  };
}

function expandRepeatToSteps(
  repeatCount: number,
  legs: WorkoutBodyLeg[],
  ctx: ReturnType<typeof buildPaceResolutionContext>,
  scheduleMiles: number,
  remainderMiles: number
): WorkoutStep[] {
  if (legs.length === 2) {
    const work = legToStep(legs[0]!, ctx, scheduleMiles, remainderMiles, 1, repeatCount);
    const recovery = legToStep(legs[1]!, ctx, scheduleMiles, remainderMiles, 2);
    return [work, recovery];
  }

  if (legs.length === 1) {
    return [legToStep(legs[0]!, ctx, scheduleMiles, remainderMiles, 1, repeatCount)];
  }

  const out: WorkoutStep[] = [];
  let order = 1;
  for (let c = 0; c < repeatCount; c++) {
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i]!;
      const lastCycle = c === repeatCount - 1;
      const trailingRecovery =
        i === legs.length - 1 &&
        (leg.intensity === "RECOVERY" || /recovery/i.test(leg.title));
      if (lastCycle && trailingRecovery) continue;
      out.push(legToStep(leg, ctx, scheduleMiles, remainderMiles, order++));
    }
  }
  return out;
}

function milesForScale(leg: WorkoutBodyLeg): number {
  if (leg.durationType === "TIME") return 0;
  if (leg.distanceUnit === "meters") return leg.durationValue / 1609.34;
  return Number.isFinite(leg.durationValue) ? leg.durationValue : 0;
}

function scaleProgressionToSchedule(body: WorkoutBodyV1, scheduleMiles: number): WorkoutBodyV1 {
  let fixed = 0;
  let scaled = 0;
  for (const item of body.items) {
    if (item.kind === "repeat") {
      const cycle = item.legs.reduce((sum, leg) => sum + milesForScale(leg), 0);
      fixed += cycle * item.repeatCount;
      continue;
    }
    if (item.scaleToScheduleRemainder) scaled += milesForScale(item);
    else if (!item.useScheduleMiles && item.fractionOfSchedule == null) fixed += milesForScale(item);
  }
  const remainder = Math.max(0, scheduleMiles - fixed);
  if (scaled <= remainder || scaled <= 0) return body;
  const factor = remainder / scaled;
  return {
    ...body,
    items: body.items.map((item) => {
      if (item.kind !== "leg" || !item.scaleToScheduleRemainder) return item;
      return { ...item, durationValue: round(item.durationValue * factor, 2) };
    }),
  };
}

export function resolveCatalogueWorkoutBody(
  entry: Pick<workout_catalogue, "workoutBody"> & Partial<workout_catalogue>
): WorkoutBodyV1 | null {
  return workoutBodyFromJsonField(entry.workoutBody);
}

export function prescribeFromWorkoutBody(params: {
  entry: Pick<workout_catalogue, "workoutType">;
  body: WorkoutBodyV1;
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
  const body = scaleProgressionToSchedule(bookended, params.scheduleMiles);

  const steps: WorkoutStep[] = [];
  let order = 1;
  let usedMiles = 0;
  for (const item of body.items) {
    const remainder = Math.max(0, params.scheduleMiles - usedMiles);
    if (item.kind === "repeat") {
      const chunk = expandRepeatToSteps(
        item.repeatCount,
        item.legs,
        ctx,
        params.scheduleMiles,
        remainder
      );
      for (const s of chunk) {
        steps.push({ ...s, stepOrder: order++ });
        if (s.durationType === "DISTANCE") {
          const miles =
            s.durationValue > 20 ? s.durationValue / 1609.34 : s.durationValue;
          const reps =
            s.repeatCount && s.repeatCount > 1
              ? s.repeatCount
              : s.intensity === "RECOVERY"
                ? item.repeatCount
                : 1;
          usedMiles += miles * reps;
          if (s.recoveryDurationType === "DISTANCE" && s.recoveryDurationValue) {
            const rec =
              s.recoveryDurationValue > 20
                ? s.recoveryDurationValue / 1609.34
                : s.recoveryDurationValue;
            usedMiles += rec * (s.repeatCount && s.repeatCount > 1 ? s.repeatCount : 1);
          }
        }
      }
      continue;
    }
    const step = legToStep(
      item,
      ctx,
      params.scheduleMiles,
      remainder,
      order++
    );
    steps.push(step);
    if (step.durationType === "DISTANCE") {
      usedMiles +=
        step.durationValue > 20 ? step.durationValue / 1609.34 : step.durationValue;
    }
  }
  return steps;
}
