import type { workout_catalogue } from "@prisma/client";
import {
  paceTargetFromSecondsPerMile,
} from "@/lib/workout-generator/pace-calculator";
import {
  buildPaceResolutionContext,
  resolveCataloguePaceSecPerMile,
} from "@/lib/training/pace-key-resolver";
import type { AthletePaceAdjuster } from "@/lib/training/athlete-pace-adjuster";
import type { WorkoutStep } from "@/lib/training/prescription";
import type { WorkoutBodyLeg, WorkoutBodyV1 } from "@/lib/training/workout-body-types";
import { workoutBodyFromJsonField } from "@/lib/training/workout-body-parse";
import { legacyCatalogueToWorkoutBody } from "@/lib/training/catalogue-legacy-to-workout-body";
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

function legMiles(leg: WorkoutBodyLeg, scheduleMiles: number, fixedMiles: number): number {
  if (leg.useScheduleMiles) return Math.max(0, round(scheduleMiles - fixedMiles, 2));
  if (leg.distanceUnit === "meters") return round(leg.durationValue / 1609.34, 3);
  if (leg.durationType === "TIME") return 0;
  return round(leg.durationValue, 2);
}

function expandRepeatToSteps(
  repeatCount: number,
  legs: WorkoutBodyLeg[],
  ctx: ReturnType<typeof buildPaceResolutionContext>,
  scheduleMiles: number
): WorkoutStep[] {
  const out: WorkoutStep[] = [];
  let order = 1;
  const workLeg = legs[0]!;
  const recLeg = legs[1];
  const workM = legMiles(workLeg, scheduleMiles, 0);
  const workPace = resolveCataloguePaceSecPerMile({
    paceKey: workLeg.paceKey ?? null,
    legacyOffsetSecPerMile: workLeg.paceOffsetSecPerMile,
    ctx,
  });
  out.push({
    stepOrder: order++,
    title: workLeg.title,
    durationType: workLeg.durationType,
    durationValue:
      workLeg.distanceUnit === "meters" && workLeg.durationType === "DISTANCE"
        ? workLeg.durationValue
        : workM,
    ...targetsOrOpen(workPace),
    repeatCount: repeatCount,
    ...(recLeg
      ? recLeg.durationType === "TIME"
        ? {
            recoveryDurationType: "TIME",
            recoveryDurationValue: recLeg.durationValue,
          }
        : {
            recoveryDurationType: "DISTANCE",
            recoveryDurationValue:
              recLeg.distanceUnit === "meters"
                ? recLeg.durationValue
                : legMiles(recLeg, scheduleMiles, 0),
          }
      : {}),
  });
  return out;
}

function bodyItemToSteps(
  item: WorkoutBodyV1["items"][number],
  ctx: ReturnType<typeof buildPaceResolutionContext>,
  scheduleMiles: number,
  startOrder: number,
  fixedMiles: number
): WorkoutStep[] {
  if (item.kind === "repeat") {
    return expandRepeatToSteps(item.repeatCount, item.legs, ctx, scheduleMiles).map((s, i) => ({
      ...s,
      stepOrder: startOrder + i,
    }));
  }
  const leg = item;
  const isBookend =
    leg.intensity === "WARMUP" || leg.intensity === "COOLDOWN" || /warmup|cooldown/i.test(leg.title);
  const miles = legMiles(leg, scheduleMiles, fixedMiles);
  const pace = isBookend
    ? null
    : resolveCataloguePaceSecPerMile({
        paceKey: leg.paceKey ?? null,
        legacyOffsetSecPerMile: leg.paceOffsetSecPerMile,
        ctx,
      });
  const durationValue =
    leg.durationType === "TIME"
      ? leg.durationValue
      : leg.distanceUnit === "meters"
        ? leg.durationValue
        : miles;
  return [
    {
      stepOrder: startOrder,
      title: leg.title,
      durationType: leg.durationType,
      durationValue,
      ...(isBookend ? openBookend() : targetsOrOpen(pace)),
    },
  ];
}

export function resolveCatalogueWorkoutBody(entry: workout_catalogue): WorkoutBodyV1 | null {
  const fromJson = workoutBodyFromJsonField(entry.workoutBody);
  if (fromJson) return fromJson;
  return legacyCatalogueToWorkoutBody(entry);
}

export function prescribeFromWorkoutBody(params: {
  entry: workout_catalogue;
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

  let body = params.body;
  body = applyWarmupCooldownBookends({
    body,
    workoutType: params.entry.workoutType,
    existingWarmupMiles: params.entry.warmupMiles,
    existingCooldownMiles: params.entry.cooldownMiles,
  });

  const fixedMiles = body.items
    .filter((i): i is Extract<typeof i, { kind: "leg" }> => i.kind === "leg")
    .filter((l) => !l.useScheduleMiles && !l.scaleToScheduleRemainder && l.durationType === "DISTANCE")
    .reduce((sum, l) => sum + legMiles(l, params.scheduleMiles, 0), 0);

  const steps: WorkoutStep[] = [];
  let order = 1;
  for (const item of body.items) {
    const chunk = bodyItemToSteps(item, ctx, params.scheduleMiles, order, fixedMiles);
    for (const s of chunk) {
      steps.push({ ...s, stepOrder: order++ });
    }
  }
  return steps;
}