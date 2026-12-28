/**
 * Derive the old per-type form fields from workoutBody so editors can keep
 * collecting legs in the current UI, then convert on save.
 */

import { parseWorkoutBody } from "@/lib/training/workout-body-parse";
import type { WorkoutBodyLeg, WorkoutBodyV1 } from "@/lib/training/workout-body-types";

export type CatalogueLegacyPreview = {
  warmupMiles: number | null;
  cooldownMiles: number | null;
  workBaseMiles: number | null;
  workBaseReps: number | null;
  workBaseRepMeters: number | null;
  recoveryDistanceMeters: number | null;
  recoveryDurationSeconds: number | null;
  workPaceOffsetSecPerMile: number | null;
  workBasePaceOffsetSecPerMile: number | null;
  recoveryPaceOffsetSecPerMile: number | null;
  warmupFraction: number | null;
  workFraction: number | null;
  cooldownFraction: number | null;
  segmentPaceDist: unknown;
};

function isBookend(leg: WorkoutBodyLeg, kind: "warmup" | "cooldown"): boolean {
  if (kind === "warmup") {
    return leg.intensity === "WARMUP" || /warmup/i.test(leg.title);
  }
  return leg.intensity === "COOLDOWN" || /cooldown/i.test(leg.title);
}

function milesOf(leg: WorkoutBodyLeg): number | null {
  if (leg.useScheduleMiles) return null;
  if (leg.durationType === "TIME") return null;
  if (leg.distanceUnit === "meters") return null;
  return Number.isFinite(leg.durationValue) ? leg.durationValue : null;
}

function metersOf(leg: WorkoutBodyLeg): number | null {
  if (leg.durationType !== "DISTANCE") return null;
  if (leg.distanceUnit !== "meters") return null;
  return Number.isFinite(leg.durationValue) ? leg.durationValue : null;
}

function emptyPreview(): CatalogueLegacyPreview {
  return {
    warmupMiles: null,
    cooldownMiles: null,
    workBaseMiles: null,
    workBaseReps: null,
    workBaseRepMeters: null,
    recoveryDistanceMeters: null,
    recoveryDurationSeconds: null,
    workPaceOffsetSecPerMile: null,
    workBasePaceOffsetSecPerMile: null,
    recoveryPaceOffsetSecPerMile: null,
    warmupFraction: null,
    workFraction: null,
    cooldownFraction: null,
    segmentPaceDist: null,
  };
}

function segmentFromLeg(leg: WorkoutBodyLeg): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  const meters = metersOf(leg);
  const miles = milesOf(leg);
  if (meters != null) row.distanceMeters = meters;
  else if (miles != null) row.miles = miles;
  if (leg.paceOffsetSecPerMile != null) row.paceOffsetSecPerMile = leg.paceOffsetSecPerMile;
  if (leg.paceKey) row.paceKey = leg.paceKey;
  return row;
}

export function workoutBodyToLegacyPreview(json: unknown): CatalogueLegacyPreview {
  const body = parseWorkoutBody(json);
  if (!body) return emptyPreview();
  return previewFromBody(body);
}

function previewFromBody(body: WorkoutBodyV1): CatalogueLegacyPreview {
  const out = emptyPreview();
  const workLegs: WorkoutBodyLeg[] = [];
  let repeat: Extract<WorkoutBodyV1["items"][number], { kind: "repeat" }> | null = null;

  for (const item of body.items) {
    if (item.kind === "repeat") {
      if (!repeat) repeat = item;
      continue;
    }
    if (isBookend(item, "warmup")) {
      out.warmupMiles = milesOf(item);
      out.warmupFraction = item.fractionOfSchedule ?? null;
      continue;
    }
    if (isBookend(item, "cooldown")) {
      out.cooldownMiles = milesOf(item);
      out.cooldownFraction = item.fractionOfSchedule ?? null;
      continue;
    }
    workLegs.push(item);
    if (item.fractionOfSchedule != null && item.fractionOfSchedule > 0) {
      out.workFraction = item.fractionOfSchedule;
    }
  }

  if (repeat) {
    const work = repeat.legs.find((leg) => leg.intensity !== "RECOVERY") ?? repeat.legs[0];
    const recovery = repeat.legs.find((leg) => leg.intensity === "RECOVERY") ?? repeat.legs[1];
    out.workBaseReps = repeat.repeatCount;
    if (work) {
      out.workBaseRepMeters = metersOf(work);
      out.workBaseMiles = milesOf(work);
      out.workBasePaceOffsetSecPerMile = work.paceOffsetSecPerMile ?? null;
      out.workPaceOffsetSecPerMile = work.paceOffsetSecPerMile ?? null;
    }
    if (recovery) {
      if (recovery.durationType === "TIME") {
        out.recoveryDurationSeconds = Math.round(recovery.durationValue * 60);
      } else {
        out.recoveryDistanceMeters = metersOf(recovery);
      }
      out.recoveryPaceOffsetSecPerMile = recovery.paceOffsetSecPerMile ?? null;
    }
    if (repeat.recoveryDurationSeconds != null && repeat.recoveryDurationSeconds > 0) {
      out.recoveryDurationSeconds = repeat.recoveryDurationSeconds;
    }
    const segs = repeat.legs
      .filter((leg) => leg.intensity !== "RECOVERY" || metersOf(leg) != null || milesOf(leg) != null)
      .map(segmentFromLeg);
    out.segmentPaceDist = {
      layout: "blockRepeat",
      segments: segs,
      repeatCount: repeat.repeatCount,
      ...(out.recoveryDurationSeconds != null
        ? { recoveryBetweenCyclesSeconds: out.recoveryDurationSeconds }
        : {}),
    };
    return out;
  }

  if (workLegs.length === 1) {
    const work = workLegs[0]!;
    out.workBaseMiles = milesOf(work);
    out.workPaceOffsetSecPerMile = work.paceOffsetSecPerMile ?? null;
    out.workBasePaceOffsetSecPerMile = work.paceOffsetSecPerMile ?? null;
    return out;
  }

  if (workLegs.length > 1) {
    out.segmentPaceDist = workLegs.map(segmentFromLeg);
    const first = workLegs[0]!;
    out.workPaceOffsetSecPerMile = first.paceOffsetSecPerMile ?? null;
    const meters = workLegs.every((leg) => metersOf(leg) != null);
    if (meters) {
      out.workBaseReps = workLegs.length;
      out.workBaseRepMeters = metersOf(first);
      out.workBasePaceOffsetSecPerMile = first.paceOffsetSecPerMile ?? null;
    }
  }
  return out;
}

export function hydrateCatalogueFormRow<T extends Record<string, unknown>>(
  row: T | null | undefined
): T | null {
  if (!row) return null;
  if (row.workoutBody == null) return row;
  const preview = workoutBodyToLegacyPreview(row.workoutBody);
  return { ...preview, ...row, ...preview };
}
