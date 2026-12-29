/**
 * Derive the old per-type form fields from workoutBody so editors can keep
 * collecting legs in the current UI, then convert on save.
 */

import { parseWorkoutBody } from "@/lib/training/workout-body-parse";
import type { WorkoutBody, WorkoutBodySegment } from "@/lib/training/workout-body-types";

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

function isBookend(seg: WorkoutBodySegment, kind: "warmup" | "cooldown"): boolean {
  if (kind === "warmup") {
    return seg.intensity === "WARMUP" || /warmup/i.test(seg.title);
  }
  return seg.intensity === "COOLDOWN" || /cooldown/i.test(seg.title);
}

function milesOf(seg: WorkoutBodySegment): number | null {
  if (seg.durationType === "TIME") return null;
  if (seg.distanceUnit === "meters") return null;
  return Number.isFinite(seg.durationValue) ? seg.durationValue : null;
}

function metersOf(seg: WorkoutBodySegment): number | null {
  if (seg.durationType !== "DISTANCE") return null;
  if (seg.distanceUnit !== "meters") return null;
  return Number.isFinite(seg.durationValue) ? seg.durationValue : null;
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

function segmentFromWork(seg: WorkoutBodySegment): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  const meters = metersOf(seg);
  const miles = milesOf(seg);
  if (meters != null) row.distanceMeters = meters;
  else if (miles != null) row.miles = miles;
  if (seg.paceOffset != null) row.paceOffsetSecPerMile = seg.paceOffset;
  if (seg.goalRacePace) row.paceKey = "goalRacePace";
  return row;
}

export function workoutBodyToLegacyPreview(json: unknown): CatalogueLegacyPreview {
  const body = parseWorkoutBody(json);
  if (!body) return emptyPreview();
  return previewFromBody(body);
}

function previewFromBody(body: WorkoutBody): CatalogueLegacyPreview {
  const out = emptyPreview();
  const workSegs: WorkoutBodySegment[] = [];
  let repeatBlock: (typeof body.workBlocks)[number] | null = null;

  for (const block of body.workBlocks) {
    if (block.repeatCount > 1 && block.segments.length >= 1) {
      if (!repeatBlock) repeatBlock = block;
    }
    for (const seg of block.segments) {
      if (isBookend(seg, "warmup")) {
        out.warmupMiles = milesOf(seg);
        continue;
      }
      if (isBookend(seg, "cooldown")) {
        out.cooldownMiles = milesOf(seg);
        continue;
      }
      if (block.repeatCount === 1 && block.segments.length === 1) {
        workSegs.push(seg);
      }
    }
  }

  if (repeatBlock) {
    const work =
      repeatBlock.segments.find((s) => s.intensity !== "RECOVERY") ?? repeatBlock.segments[0];
    const recovery = repeatBlock.segments.find((s) => s.intensity === "RECOVERY");
    out.workBaseReps = repeatBlock.repeatCount;
    if (work) {
      out.workBaseRepMeters = metersOf(work);
      out.workBaseMiles = milesOf(work);
      out.workBasePaceOffsetSecPerMile = work.paceOffset ?? null;
      out.workPaceOffsetSecPerMile = work.paceOffset ?? null;
    }
    if (recovery) {
      if (recovery.durationType === "TIME") {
        out.recoveryDurationSeconds = Math.round(recovery.durationValue * 60);
      } else {
        out.recoveryDistanceMeters = metersOf(recovery);
      }
      out.recoveryPaceOffsetSecPerMile = recovery.paceOffset ?? null;
    }
    const segs = repeatBlock.segments
      .filter(
        (seg) =>
          seg.intensity !== "RECOVERY" || metersOf(seg) != null || milesOf(seg) != null
      )
      .map(segmentFromWork);
    out.segmentPaceDist = {
      layout: "blockRepeat",
      segments: segs,
      repeatCount: repeatBlock.repeatCount,
      ...(out.recoveryDurationSeconds != null
        ? { recoveryBetweenCyclesSeconds: out.recoveryDurationSeconds }
        : {}),
    };
    return out;
  }

  if (workSegs.length === 1) {
    const work = workSegs[0]!;
    out.workBaseMiles = milesOf(work);
    out.workPaceOffsetSecPerMile = work.paceOffset ?? null;
    out.workBasePaceOffsetSecPerMile = work.paceOffset ?? null;
    return out;
  }

  if (workSegs.length > 1) {
    out.segmentPaceDist = workSegs.map(segmentFromWork);
    const first = workSegs[0]!;
    out.workPaceOffsetSecPerMile = first.paceOffset ?? null;
    const meters = workSegs.every((leg) => metersOf(leg) != null);
    if (meters) {
      out.workBaseReps = workSegs.length;
      out.workBaseRepMeters = metersOf(first);
      out.workBasePaceOffsetSecPerMile = first.paceOffset ?? null;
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