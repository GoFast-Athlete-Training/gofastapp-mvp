/**
 * Prescription: expand a catalogue row (+ schedule miles, 5K anchor, race pace)
 * into Garmin-style workout steps. Includes optional type+miles fallback descriptors
 * for standalone generate routes (no DB catalogue row).
 */

import type { WorkoutType } from "@prisma/client";
import type { LegacyCatalogueShape } from "@/lib/training/catalogue-legacy-to-workout-body";
import { parseWorkoutBody } from "@/lib/training/workout-body-parse";
import { prescribeFromWorkoutBody } from "@/lib/training/prescribe-workout-body";

export type CataloguePrescribeEntry = LegacyCatalogueShape & {
  workoutType: WorkoutType;
  paceAnchor?: string;
  workoutBody?: unknown;
  title?: string;
  name?: string;
};
import {
  getTrainingPaces,
  paceTargetFromSecondsPerMile,
  type PaceZone,
  type TrainingPaces,
} from "@/lib/workout-generator/pace-calculator";
import { isGoalRacePaceAnchor, isMpSimulationAnchor } from "@/lib/training/goal-pace-calculator";
import {
  distributeCatalogueMiles,
  detectDistributeMode,
  isCanonicalWorkFractionOnlyLongRun,
  type DistributedBags,
} from "@/lib/training/catalogue-distribute";
import { setPaceTargetSecPerMile } from "@/lib/training/set-pace-targets";
import {
  betweenRepRecoveryForMaterialization,
  type CatalogueBetweenRepRecovery,
} from "@/lib/training/catalogue-interval-recovery";
import {
  buildPaceResolutionContext,
  resolveCataloguePaceSecPerMile,
  type PaceResolutionContext,
} from "@/lib/training/pace-key-resolver";
import type { AthletePaceAdjuster } from "@/lib/training/athlete-pace-adjuster";
import {
  catalogueSegmentDistanceMiles,
  isTempoWorkSegmentList,
} from "@/lib/training/catalogue-segment-distance";

/** One materialized segment step (matches legacy API / DB segment row shape). */
export type WorkoutStep = {
  stepOrder: number;
  title: string;
  intensity?: "WARMUP" | "COOLDOWN" | "ACTIVE" | "RECOVERY" | "INTERVAL" | null;
  durationType: "DISTANCE" | "TIME";
  durationValue: number;
  targets?: Array<{ type: string; valueLow?: number; valueHigh?: number }>;
  repeatCount?: number;
  /** Garmin between-rep recovery on repeat blocks (miles or minutes). */
  recoveryDurationType?: string | null;
  recoveryDurationValue?: number | null;
};

function round(n: number, d: number): number {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

/** Anchor + sec/mi offset → absolute sec/mi, or null if no offset (= no pace target → Garmin OPEN). */
function secPerMile(
  anchor: number,
  offset: number | null | undefined
): number | null {
  if (offset == null) return null;
  return Math.max(1, anchor + offset);
}

function targetsOrOpen(paceSecPerMile: number | null): Pick<WorkoutStep, "targets"> | object {
  if (paceSecPerMile == null) return {};
  return { targets: [paceTargetFromSecondsPerMile(paceSecPerMile)] };
}

/** Warmup / cooldown: distance-only bookends — never prescribe pace (Garmin OPEN). */
function openBookendStepFields(): Pick<WorkoutStep, "targets"> | object {
  return {};
}

/**
 * Long-run progression bookends: null/undefined → no bookend (0 mi);
 * explicit 0 opts out; positive values are absolute miles.
 */
function longRunProgressionBookendMiles(
  authored: number | null | undefined,
  _totalMiles: number
): number {
  if (authored != null && Number.isFinite(Number(authored))) {
    const v = Number(authored);
    if (v <= 0) return 0;
    return round(v, 2);
  }
  return 0;
}

function isBookendSegmentTitle(title: string): boolean {
  const t = (title || "").toLowerCase();
  return t.includes("warm") || t.includes("cool");
}

function appendBetweenRepRecoveryStep(
  out: WorkoutStep[],
  stepOrder: number,
  rec: CatalogueBetweenRepRecovery,
  recPace: number | null
): number {
  if (rec.kind === "none") return stepOrder;
  if (rec.kind === "time") {
    out.push({
      stepOrder,
      title: "Recovery",
      durationType: "TIME",
      durationValue: rec.durationValueMinutes,
      ...targetsOrOpen(recPace),
    });
    return stepOrder + 1;
  }
  out.push({
    stepOrder,
    title: "Recovery",
    durationType: "DISTANCE",
    durationValue: rec.durationValueMiles,
    ...targetsOrOpen(recPace),
  });
  return stepOrder + 1;
}

/** Scale peak mpFraction by plan cycle position (0–3 → 25%–100% of peak). */
export function effectiveMpFraction(
  peakFraction: number | null | undefined,
  planCycleIndex: number | null | undefined
): number {
  const peak =
    peakFraction != null && Number.isFinite(peakFraction) && peakFraction > 0
      ? Math.min(0.85, peakFraction)
      : 0.15;
  if (planCycleIndex == null || !Number.isFinite(planCycleIndex)) {
    return peak;
  }
  const idx = Math.max(0, Math.min(3, Math.floor(planCycleIndex)));
  const scale = 0.25 + (idx / 3) * 0.75;
  return Math.min(0.85, peak * scale);
}

/** Goal-MP prescription always resolves to a numeric pace (never conversational / OPEN). */
function mpPaceSecPerMile(params: {
  entry: CataloguePrescribeEntry;
  fitnessAnchorSec: number;
  racePaceSecPerMile: number | null;
}): number {
  const resolved = setPaceTargetSecPerMile({
    paceAnchor: params.entry.paceAnchor,
    fitnessAnchorSecPerMile: params.fitnessAnchorSec,
    goalRacePaceSecPerMile: params.racePaceSecPerMile,
    workPaceOffsetSecPerMile: params.entry.workPaceOffsetSecPerMile,
    mpPaceOffsetSecPerMile: params.entry.mpPaceOffsetSecPerMile,
  });
  if (resolved != null) return resolved;
  const paces = getTrainingPaces(params.fitnessAnchorSec);
  return paces.marathon;
}

function buildLongRunGoalPaceStepsFromBags(params: {
  bags: DistributedBags;
  totalMiles: number;
  longP: number | null;
  mpP: number;
  workAtBack: boolean;
}): WorkoutStep[] {
  const { bags, totalMiles, longP, mpP, workAtBack } = params;
  let order = 1;
  const out: WorkoutStep[] = [];

  const pushWarmup = (miles: number) => {
    if (miles <= 0.05) return;
    out.push({
      stepOrder: order++,
      title: "Warmup",
      durationType: "DISTANCE",
      durationValue: round(miles, 2),
      ...openBookendStepFields(),
    });
  };
  const pushEasy = (miles: number) => {
    if (miles <= 0.05) return;
    out.push({
      stepOrder: order++,
      title: "Long Run",
      durationType: "DISTANCE",
      durationValue: round(miles, 2),
      ...targetsOrOpen(longP),
    });
  };
  const pushMp = (miles: number) => {
    if (miles <= 0.05) return;
    out.push({
      stepOrder: order++,
      title: "Goal marathon pace",
      durationType: "DISTANCE",
      durationValue: round(miles, 2),
      targets: [paceTargetFromSecondsPerMile(mpP)],
    });
  };
  const pushCooldown = (miles: number) => {
    if (miles <= 0.05) return;
    out.push({
      stepOrder: order++,
      title: "Cooldown",
      durationType: "DISTANCE",
      durationValue: round(miles, 2),
      ...openBookendStepFields(),
    });
  };

  if (workAtBack) {
    const workM = round(Math.min(Math.max(0.25, bags.workMiles), round(totalMiles * 0.9, 2)), 2);
    const easyM = round(Math.max(0.25, totalMiles - workM), 2);
    pushEasy(easyM);
    pushMp(workM);
    return out;
  }

  pushWarmup(bags.warmupMiles);
  pushMp(bags.workMiles);
  pushEasy(bags.easyRemainderMiles);
  pushCooldown(bags.cooldownMiles);
  return out;
}

function buildPaceCtx(params: {
  anchorSecondsPerMile: number;
  racePaceSecondsPerMile: number | null;
  workoutType: WorkoutType | string;
  paceAdjuster?: AthletePaceAdjuster | null;
  presetNudgeSecPerMile?: number | null;
}): PaceResolutionContext {
  return buildPaceResolutionContext({
    anchorSecondsPerMile: params.anchorSecondsPerMile,
    racePaceSecondsPerMile: params.racePaceSecondsPerMile,
    workoutType: params.workoutType,
    paceAdjuster: params.paceAdjuster,
    presetNudgeSecPerMile: params.presetNudgeSecPerMile,
  });
}

function resolveSegmentPaceSecPerMile(
  row: { paceKey?: unknown; paceOffsetSecPerMile?: number | null },
  ctx: PaceResolutionContext
): number | null {
  const paceKey = typeof row.paceKey === "string" ? row.paceKey : null;
  return resolveCataloguePaceSecPerMile({
    paceKey,
    legacyOffsetSecPerMile: row.paceOffsetSecPerMile,
    ctx,
  });
}

function isMilesWorkSegmentList(
  v: unknown
): v is Array<{ miles: number; paceOffsetSecPerMile?: number | null; paceKey?: string | null; reps?: number }> {
  if (!Array.isArray(v) || v.length === 0) return false;
  for (const row of v) {
    if (row == null || typeof row !== "object" || Array.isArray(row)) return false;
    const o = row as { miles?: unknown; paceOffsetSecPerMile?: unknown; paceKey?: unknown };
    const m = o.miles;
    if (m == null || !Number.isFinite(Number(m)) || Number(m) <= 0) return false;
  }
  return true;
}

function isIntervalWorkSegmentList(
  v: unknown
): v is { distanceMeters: number; paceOffsetSecPerMile: number; reps?: number }[] {
  if (!Array.isArray(v) || v.length === 0) return false;
  for (const row of v) {
    if (row == null || typeof row !== "object" || Array.isArray(row)) return false;
    const o = row as { distanceMeters?: unknown; paceOffsetSecPerMile?: unknown };
    const d = o.distanceMeters;
    if (d == null || !Number.isFinite(Number(d)) || Number(d) <= 0) return false;
  }
  return true;
}

/**
 * Intervals — repeat a fixed sequence as one block (Over/Under): no recovery between segments inside the block;
 * optional timed jog between whole cycles. Stored as an object (not a plain array) in segmentPaceDist.
 *
 * ```json
 * {
 *   "layout": "blockRepeat",
 *   "segments": [{ "distanceMeters": 1609, "paceOffsetSecPerMile": 45 }],
 *   "repeatCount": 2,
 *   "recoveryBetweenCyclesSeconds": 90
 * }
 * ```
 *
 * TIME recovery segments use durationValue in **minutes** (same as Garmin assembler); e.g. 90s → 1.5.
 */
type IntervalBlockRepeatPayload = {
  layout: "blockRepeat";
  segments: Array<{
    distanceMeters: number;
    paceOffsetSecPerMile: number | null;
    paceKey?: string | null;
  }>;
  repeatCount: number;
  recoveryBetweenCyclesSeconds?: number;
};

function parseIntervalBlockRepeatPayload(v: unknown): IntervalBlockRepeatPayload | null {
  if (v == null || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (o.layout !== "blockRepeat") return null;
  const segments = o.segments;
  if (!Array.isArray(segments) || segments.length === 0) return null;
  const parsedSegs: IntervalBlockRepeatPayload["segments"] = [];
  for (const row of segments) {
    if (row == null || typeof row !== "object" || Array.isArray(row)) return null;
    const r = row as {
      distanceMeters?: unknown;
      paceOffsetSecPerMile?: unknown;
      paceKey?: unknown;
    };
    const dm = Number(r.distanceMeters);
    if (!Number.isFinite(dm) || dm <= 0) return null;
    let paceOffsetSecPerMile: number | null = null;
    if (Object.prototype.hasOwnProperty.call(r, "paceOffsetSecPerMile")) {
      const raw = r.paceOffsetSecPerMile;
      if (raw != null && raw !== "") {
        const off = Number(raw);
        if (!Number.isFinite(off)) return null;
        paceOffsetSecPerMile = Math.round(off);
      }
    }
    parsedSegs.push({
      distanceMeters: Math.round(dm),
      paceOffsetSecPerMile,
      paceKey: typeof r.paceKey === "string" ? r.paceKey : null,
    });
  }
  const rc = Number(o.repeatCount);
  const repeatCount =
    Number.isFinite(rc) && rc >= 1 ? Math.min(99, Math.round(rc)) : 1;
  let recoveryBetweenCyclesSeconds: number | undefined;
  if (Object.prototype.hasOwnProperty.call(o, "recoveryBetweenCyclesSeconds")) {
    const rs = Number(o.recoveryBetweenCyclesSeconds);
    if (Number.isFinite(rs) && rs > 0) recoveryBetweenCyclesSeconds = Math.round(rs);
  }
  return {
    layout: "blockRepeat",
    segments: parsedSegs,
    repeatCount,
    recoveryBetweenCyclesSeconds,
  };
}

/**
 * Tempo — repeat a mile-based sequence with optional timed jog between whole cycles.
 * Same envelope as intervals blockRepeat; segments may use `miles` or `distanceMeters`.
 */
type TempoBlockRepeatPayload = {
  layout: "blockRepeat";
  segments: Array<{
    miles: number;
    paceOffsetSecPerMile: number | null;
    paceKey?: string | null;
  }>;
  repeatCount: number;
  recoveryBetweenCyclesSeconds?: number;
};

function parseTempoBlockRepeatPayload(v: unknown): TempoBlockRepeatPayload | null {
  if (v == null || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (o.layout !== "blockRepeat") return null;
  const segments = o.segments;
  if (!Array.isArray(segments) || segments.length === 0) return null;
  const parsedSegs: TempoBlockRepeatPayload["segments"] = [];
  for (const row of segments) {
    if (row == null || typeof row !== "object" || Array.isArray(row)) return null;
    const r = row as {
      miles?: unknown;
      distanceMeters?: unknown;
      paceOffsetSecPerMile?: unknown;
      paceKey?: unknown;
    };
    const miles = catalogueSegmentDistanceMiles(r);
    if (miles == null) return null;
    let paceOffsetSecPerMile: number | null = null;
    if (Object.prototype.hasOwnProperty.call(r, "paceOffsetSecPerMile")) {
      const raw = r.paceOffsetSecPerMile;
      if (raw != null && raw !== "") {
        const off = Number(raw);
        if (!Number.isFinite(off)) return null;
        paceOffsetSecPerMile = Math.round(off);
      }
    }
    parsedSegs.push({
      miles,
      paceOffsetSecPerMile,
      paceKey: typeof r.paceKey === "string" ? r.paceKey : null,
    });
  }
  const rc = Number(o.repeatCount);
  const repeatCount =
    Number.isFinite(rc) && rc >= 1 ? Math.min(99, Math.round(rc)) : 1;
  let recoveryBetweenCyclesSeconds: number | undefined;
  if (Object.prototype.hasOwnProperty.call(o, "recoveryBetweenCyclesSeconds")) {
    const rs = Number(o.recoveryBetweenCyclesSeconds);
    if (Number.isFinite(rs) && rs > 0) recoveryBetweenCyclesSeconds = Math.round(rs);
  }
  return {
    layout: "blockRepeat",
    segments: parsedSegs,
    repeatCount,
    recoveryBetweenCyclesSeconds,
  };
}

function buildSustainedWorkoutBlock(params: {
  entry: CataloguePrescribeEntry;
  totalMiles: number;
  anchorSecondsPerMile: number;
  title: string;
  paceCtx: PaceResolutionContext;
}): WorkoutStep[] {
  const { entry, totalMiles, anchorSecondsPerMile, title, paceCtx } = params;
  const warmupM = entry.warmupMiles ?? round(totalMiles * 0.15, 2);
  const cooldownM = entry.cooldownMiles ?? round(totalMiles * 0.15, 2);
  const prescribedMain = entry.workBaseMiles;
  const mainM = round(
    prescribedMain != null && prescribedMain > 0
      ? Math.min(prescribedMain, Math.max(0.25, totalMiles - warmupM - cooldownM))
      : Math.max(0.25, totalMiles - warmupM - cooldownM),
    2
  );
  const workPace = resolveCataloguePaceSecPerMile({
    paceKey: null,
    legacyOffsetSecPerMile: entry.workPaceOffsetSecPerMile,
    ctx: paceCtx,
  });
  let order = 1;
  const out: WorkoutStep[] = [];
  if (warmupM > 0) {
    out.push({
      stepOrder: order++,
      title: "Warmup",
      durationType: "DISTANCE",
      durationValue: warmupM,
      ...openBookendStepFields(),
    });
  }
  out.push({
    stepOrder: order++,
    title,
    durationType: "DISTANCE",
    durationValue: mainM,
    ...targetsOrOpen(workPace),
  });
  if (cooldownM > 0) {
    out.push({
      stepOrder: order++,
      title: "Cooldown",
      durationType: "DISTANCE",
      durationValue: cooldownM,
      ...openBookendStepFields(),
    });
  }
  return out;
}

export function prescribe(params: {
  entry: CataloguePrescribeEntry;
  scheduleMiles: number;
  anchorSecondsPerMile: number;
  racePaceSecondsPerMile?: number | null;
  planCycleIndex?: number | null;
  /** When set (e.g. plan easyRunConfig), overrides catalogue work pace offset for Easy type only. */
  easyWorkPaceOffsetOverrideSecPerMile?: number | null;
  /** Athlete per-type pace adjuster — added after catalogue offset at materialization. */
  paceAdjuster?: AthletePaceAdjuster | null;
  /** Catalog preset nudge, added after the catalogue offset. Default 0. */
  presetPaceNudgeSecPerMile?: number | null;
}): WorkoutStep[] {
  const {
    entry,
    scheduleMiles,
    anchorSecondsPerMile,
    racePaceSecondsPerMile = null,
    planCycleIndex = null,
    easyWorkPaceOffsetOverrideSecPerMile = null,
    paceAdjuster = null,
    presetPaceNudgeSecPerMile = 0,
  } = params;
  const totalMiles = scheduleMiles;
  const declared = parseWorkoutBody(entry.workoutBody);
  if (declared) {
    let body = declared;
    if (
      entry.workoutType === "Easy" &&
      easyWorkPaceOffsetOverrideSecPerMile != null &&
      Number.isFinite(easyWorkPaceOffsetOverrideSecPerMile)
    ) {
      body = {
        workBlocks: declared.workBlocks.map((block) => ({
          ...block,
          segments: block.segments.map((seg) =>
            seg.intensity !== "WARMUP" &&
            seg.intensity !== "COOLDOWN" &&
            !seg.goalRacePace
              ? { ...seg, paceOffset: easyWorkPaceOffsetOverrideSecPerMile }
              : seg
          ),
        })),
      };
    }
    return prescribeFromWorkoutBody({
      entry: {
        workoutType: entry.workoutType as WorkoutType,
      },
      body,
      scheduleMiles: totalMiles,
      anchorSecondsPerMile,
      racePaceSecondsPerMile,
      paceAdjuster,
      presetPaceNudgeSecPerMile,
    });
  }

  const type = entry.workoutType as WorkoutType;
  const paceCtx = buildPaceCtx({
    anchorSecondsPerMile,
    racePaceSecondsPerMile,
    workoutType: type,
    paceAdjuster,
    presetNudgeSecPerMile: presetPaceNudgeSecPerMile,
  });

  if (type === "Easy") {
    const legacyWorkOffset =
      easyWorkPaceOffsetOverrideSecPerMile != null &&
      Number.isFinite(easyWorkPaceOffsetOverrideSecPerMile)
        ? easyWorkPaceOffsetOverrideSecPerMile
        : entry.workPaceOffsetSecPerMile;
    const workPaceSec = resolveCataloguePaceSecPerMile({
      paceKey: null,
      legacyOffsetSecPerMile: legacyWorkOffset,
      ctx: paceCtx,
    });
    const warmupM = entry.warmupMiles != null && entry.warmupMiles > 0 ? round(entry.warmupMiles, 2) : 0;
    const cooldownM =
      entry.cooldownMiles != null && entry.cooldownMiles > 0 ? round(entry.cooldownMiles, 2) : 0;
    const explicitWorkM =
      entry.workBaseMiles != null && entry.workBaseMiles > 0 ? round(entry.workBaseMiles, 2) : null;
    const workM = Math.max(
      0,
      explicitWorkM ?? round(totalMiles - warmupM - cooldownM, 2)
    );
    let order = 1;
    const out: WorkoutStep[] = [];
    if (warmupM > 0) {
      out.push({
        stepOrder: order++,
        title: "Warmup",
        durationType: "DISTANCE",
        durationValue: warmupM,
        ...openBookendStepFields(),
      });
    }
    if (workM > 0) {
      out.push({
        stepOrder: order++,
        title: "Work",
        durationType: "DISTANCE",
        durationValue: round(workM, 2),
        ...targetsOrOpen(workPaceSec),
      });
    }
    if (cooldownM > 0) {
      out.push({
        stepOrder: order++,
        title: "Cooldown",
        durationType: "DISTANCE",
        durationValue: cooldownM,
        ...openBookendStepFields(),
      });
    }
    return out;
  }

  if (type === "LongRun") {
    const longP = resolveCataloguePaceSecPerMile({
      paceKey: null,
      legacyOffsetSecPerMile: entry.workPaceOffsetSecPerMile,
      ctx: paceCtx,
    });
    const mpP = mpPaceSecPerMile({
      entry,
      fitnessAnchorSec: anchorSecondsPerMile,
      racePaceSecPerMile: racePaceSecondsPerMile,
    });

    const wj = entry.segmentPaceDist;
    const isMpLongRun = isMpSimulationAnchor(entry.paceAnchor);
    if (!isMpLongRun && isMilesWorkSegmentList(wj)) {
      const warmupM = longRunProgressionBookendMiles(entry.warmupMiles, totalMiles);
      const cooldownM = longRunProgressionBookendMiles(entry.cooldownMiles, totalMiles);
      const workBudget = Math.max(0, round(totalMiles - warmupM - cooldownM, 2));

      type ParsedProgSeg = {
        miles: number;
        paceOffsetSecPerMile?: number | null;
        paceKey?: string | null;
      };
      const parsedSegs: ParsedProgSeg[] = [];
      let sumSeg = 0;
      for (const seg of wj) {
        const m = round(Math.max(0, Number(seg.miles)), 2);
        if (m <= 0) continue;
        const row = seg as ParsedProgSeg;
        parsedSegs.push({ ...row, miles: m });
        sumSeg += m;
      }

      const scale =
        sumSeg > workBudget && sumSeg > 0 && workBudget > 0 ? workBudget / sumSeg : 1;

      let order = 1;
      const out: WorkoutStep[] = [];
      if (warmupM > 0) {
        out.push({
          stepOrder: order++,
          title: "Warmup",
          durationType: "DISTANCE",
          durationValue: warmupM,
          ...openBookendStepFields(),
        });
      }
      let scaledSum = 0;
      for (const seg of parsedSegs) {
        const m = round(seg.miles * scale, 2);
        if (m <= 0) continue;
        scaledSum += m;
        const p = resolveSegmentPaceSecPerMile(seg, paceCtx);
        const segTitle =
          p != null && Math.abs(p - mpP) <= 8
            ? "Goal marathon pace"
            : p != null && longP != null && Math.abs(p - longP) <= 8
              ? "Long run"
              : "Long run";
        out.push({
          stepOrder: order++,
          title: segTitle,
          durationType: "DISTANCE",
          durationValue: m,
          ...targetsOrOpen(p),
        });
      }
      const remain = round(Math.max(0, workBudget - scaledSum), 2);
      if (remain > 0.05) {
        out.push({
          stepOrder: order++,
          title: "Long Run",
          durationType: "DISTANCE",
          durationValue: remain,
          ...targetsOrOpen(longP),
        });
      }
      if (cooldownM > 0) {
        out.push({
          stepOrder: order++,
          title: "Cooldown",
          durationType: "DISTANCE",
          durationValue: cooldownM,
          ...openBookendStepFields(),
        });
      }
      if (out.length > 0) return out;
    }

    const wf0 = entry.warmupFraction;
    const wkf0 = entry.workFraction;
    const cf0 = entry.cooldownFraction;
    const isGoalPaceLongRun = isGoalRacePaceAnchor(entry.paceAnchor) || isMpSimulationAnchor(entry.paceAnchor);
    const distributeMode = detectDistributeMode(entry);

    if (isGoalPaceLongRun && (distributeMode !== "none" || isCanonicalWorkFractionOnlyLongRun(entry))) {
      const bags = distributeCatalogueMiles(entry, totalMiles);
      const workAtBack = isCanonicalWorkFractionOnlyLongRun(entry);
      const steps = buildLongRunGoalPaceStepsFromBags({
        bags,
        totalMiles,
        longP,
        mpP,
        workAtBack,
      });
      if (steps.length > 0) return steps;
    }

    const legacyMpFractionSimulation =
      isGoalPaceLongRun &&
      distributeMode === "none" &&
      ((wf0 != null && wf0 > 0) ||
        (wkf0 != null && wkf0 > 0) ||
        (cf0 != null && cf0 > 0));

    const mpSimulationBookendsAuthored =
      isGoalPaceLongRun &&
      !legacyMpFractionSimulation &&
      distributeMode === "miles" &&
      (entry.warmupMiles != null || entry.cooldownMiles != null);

    // Miles-only bookends: absolute warmup/cooldown; marathon-pace block = remainder.
    if (isGoalPaceLongRun && mpSimulationBookendsAuthored) {
      const bags = distributeCatalogueMiles(entry, totalMiles);
      const steps = buildLongRunGoalPaceStepsFromBags({
        bags,
        totalMiles,
        longP,
        mpP,
        workAtBack: false,
      });
      if (steps.length > 0) return steps;
    }

    if (legacyMpFractionSimulation) {
      const wf = Math.max(0, wf0 ?? 0);
      const wfk = Math.max(0, wkf0 ?? 0);
      const cf = Math.max(0, cf0 ?? 0);
      const wM = round(totalMiles * wf, 2);
      const workM = round(totalMiles * wfk, 2);
      const cM = round(totalMiles * cf, 2);
      let rem = round(totalMiles - wM - workM - cM, 2);
      if (rem < 0) rem = 0;
      let order = 1;
      const out: WorkoutStep[] = [];
      if (wM > 0.05) {
        out.push({
          stepOrder: order++,
          title: "Warmup",
          durationType: "DISTANCE",
          durationValue: wM,
          ...openBookendStepFields(),
        });
      }
      if (workM > 0.05) {
        out.push({
          stepOrder: order++,
          title: "Goal marathon pace",
          durationType: "DISTANCE",
          durationValue: workM,
          targets: [paceTargetFromSecondsPerMile(mpP)],
        });
      }
      if (rem > 0.05) {
        out.push({
          stepOrder: order++,
          title: "Long Run",
          durationType: "DISTANCE",
          durationValue: rem,
          ...targetsOrOpen(longP),
        });
      }
      if (cM > 0.05) {
        out.push({
          stepOrder: order++,
          title: "Cooldown",
          durationType: "DISTANCE",
          durationValue: cM,
          ...openBookendStepFields(),
        });
      }
      if (out.length > 0) return out;
    }

    const usesConfigurableMp =
      !isGoalPaceLongRun &&
      ((entry.mpTotalMiles != null && entry.mpTotalMiles > 0) ||
        (entry.mpFraction != null && entry.mpFraction > 0));

    if (!usesConfigurableMp) {
      return [
        {
          stepOrder: 1,
          title: "Long Run",
          durationType: "DISTANCE",
          durationValue: round(totalMiles, 2),
          ...targetsOrOpen(longP),
        },
      ];
    }

    let mpM: number;
    if (entry.mpTotalMiles != null && entry.mpTotalMiles > 0) {
      mpM = round(Math.min(entry.mpTotalMiles, totalMiles * 0.9), 2);
    } else {
      const peakFrac =
        entry.mpFraction != null && entry.mpFraction > 0 ? entry.mpFraction : 0.35;
      mpM = round(totalMiles * effectiveMpFraction(peakFrac, planCycleIndex), 2);
    }
    mpM = Math.min(mpM, round(totalMiles * 0.9, 2));
    mpM = Math.max(0.25, mpM);
    const easyRemain = round(Math.max(0.25, totalMiles - mpM), 2);

    const pos = (entry.mpBlockPosition ?? "BACK_HALF").toUpperCase();
    let order = 1;
    const out: WorkoutStep[] = [];

    const pushEasy = (miles: number, title: string) => {
      if (miles <= 0.05) return;
      out.push({
        stepOrder: order++,
        title,
        durationType: "DISTANCE",
        durationValue: round(miles, 2),
        ...targetsOrOpen(longP),
      });
    };
    const pushMp = (miles: number) => {
      out.push({
        stepOrder: order++,
        title: "Goal marathon pace",
        durationType: "DISTANCE",
        durationValue: round(miles, 2),
        targets: [paceTargetFromSecondsPerMile(mpP)],
      });
    };

    if (pos === "FRONT_HALF") {
      pushMp(mpM);
      pushEasy(easyRemain, "Long Run");
      return out;
    }
    if (pos === "EVEN") {
      const half = round(easyRemain / 2, 2);
      const second = round(easyRemain - half, 2);
      pushEasy(half, "Long Run");
      pushMp(mpM);
      pushEasy(second, "Long Run");
      return out;
    }
    pushEasy(easyRemain, "Long Run");
    pushMp(mpM);
    return out;
  }

  if (type === "Tempo") {
    const tj = entry.segmentPaceDist;
    const tempoBlockRepeat = parseTempoBlockRepeatPayload(tj);
    if (tempoBlockRepeat) {
      const warmupM =
        entry.warmupMiles != null && entry.warmupMiles > 0 ? round(entry.warmupMiles, 2) : 0;
      const cooldownM =
        entry.cooldownMiles != null && entry.cooldownMiles > 0 ? round(entry.cooldownMiles, 2) : 0;
      const recPace = resolveCataloguePaceSecPerMile({
        paceKey: "recoveryJog",
        legacyOffsetSecPerMile: entry.recoveryPaceOffsetSecPerMile,
        ctx: paceCtx,
      });
      const repeatCount = Math.max(1, tempoBlockRepeat.repeatCount);
      const recSec = tempoBlockRepeat.recoveryBetweenCyclesSeconds;
      const recMinutes =
        recSec != null && recSec > 0 ? round(recSec / 60, 4) : null;

      let order = 1;
      const out: WorkoutStep[] = [];
      if (warmupM > 0) {
        out.push({
          stepOrder: order++,
          title: "Warmup",
          durationType: "DISTANCE",
          durationValue: warmupM,
          ...openBookendStepFields(),
        });
      }
      for (let c = 0; c < repeatCount; c++) {
        for (const seg of tempoBlockRepeat.segments) {
          const tp = resolveSegmentPaceSecPerMile(seg, paceCtx);
          out.push({
            stepOrder: order++,
            title: "Tempo",
            durationType: "DISTANCE",
            durationValue: seg.miles,
            ...targetsOrOpen(tp),
          });
        }
        if (c < repeatCount - 1 && recMinutes != null && recMinutes > 0) {
          out.push({
            stepOrder: order++,
            title: "Recovery",
            durationType: "TIME",
            durationValue: recMinutes,
            ...targetsOrOpen(recPace),
          });
        }
      }
      if (cooldownM > 0) {
        out.push({
          stepOrder: order++,
          title: "Cooldown",
          durationType: "DISTANCE",
          durationValue: cooldownM,
          ...openBookendStepFields(),
        });
      }
      if (out.length > 0) return out;
    }

    if (isTempoWorkSegmentList(tj)) {
      const warmupM = entry.warmupMiles != null && entry.warmupMiles > 0 ? round(entry.warmupMiles, 2) : 0;
      const cooldownM =
        entry.cooldownMiles != null && entry.cooldownMiles > 0 ? round(entry.cooldownMiles, 2) : 0;
      let order = 1;
      const out: WorkoutStep[] = [];
      if (warmupM > 0) {
        out.push({
          stepOrder: order++,
          title: "Warmup",
          durationType: "DISTANCE",
          durationValue: warmupM,
          ...openBookendStepFields(),
        });
      }
      let sumSeg = 0;
      for (const seg of tj) {
        const resolvedMiles = catalogueSegmentDistanceMiles(seg);
        const m = round(Math.max(0, resolvedMiles ?? 0), 2);
        if (m <= 0) continue;
        const repsRaw = (seg as { reps?: unknown }).reps;
        const reps = Math.max(1, Math.round(Number(repsRaw) || 1));
        const tp = resolveSegmentPaceSecPerMile(
          seg as { paceKey?: string | null; paceOffsetSecPerMile?: number | null },
          paceCtx
        );
        for (let r = 0; r < reps; r++) {
          sumSeg += m;
          out.push({
            stepOrder: order++,
            title: "Tempo",
            durationType: "DISTANCE",
            durationValue: m,
            ...targetsOrOpen(tp),
          });
        }
      }
      const remain = round(
        Math.max(0, totalMiles - warmupM - cooldownM - sumSeg),
        2
      );
      if (remain > 0.05) {
        const mainP = resolveCataloguePaceSecPerMile({
          paceKey: null,
          legacyOffsetSecPerMile: entry.workPaceOffsetSecPerMile,
          ctx: paceCtx,
        });
        out.push({
          stepOrder: order++,
          title: "Tempo",
          durationType: "DISTANCE",
          durationValue: remain,
          ...targetsOrOpen(mainP),
        });
      }
      if (cooldownM > 0) {
        out.push({
          stepOrder: order++,
          title: "Cooldown",
          durationType: "DISTANCE",
          durationValue: cooldownM,
          ...openBookendStepFields(),
        });
      }
      if (out.length > 0) return out;
    }
    return buildSustainedWorkoutBlock({
      entry,
      totalMiles,
      anchorSecondsPerMile,
      title: "Tempo",
      paceCtx,
    });
  }

  if (type === "Intervals") {
    const ij = entry.segmentPaceDist;
    const blockRepeat = parseIntervalBlockRepeatPayload(ij);
    if (blockRepeat) {
      const warmupM = entry.warmupMiles ?? round(totalMiles * 0.15, 2);
      const cooldownM = entry.cooldownMiles ?? round(totalMiles * 0.15, 2);
      const recPace = resolveCataloguePaceSecPerMile({
        paceKey: "recoveryJog",
        legacyOffsetSecPerMile: entry.recoveryPaceOffsetSecPerMile,
        ctx: paceCtx,
      });
      const repeatCount = Math.max(1, blockRepeat.repeatCount);
      const recSec = blockRepeat.recoveryBetweenCyclesSeconds;
      const recMinutes =
        recSec != null && recSec > 0 ? round(recSec / 60, 4) : null;

      let order = 1;
      const out: WorkoutStep[] = [];
      if (warmupM > 0) {
        out.push({
          stepOrder: order++,
          title: "Warmup",
          durationType: "DISTANCE",
          durationValue: warmupM,
          ...openBookendStepFields(),
        });
      }
      for (let c = 0; c < repeatCount; c++) {
        for (const seg of blockRepeat.segments) {
          const intP = resolveSegmentPaceSecPerMile(seg, paceCtx);
          out.push({
            stepOrder: order++,
            title: "Interval",
            durationType: "DISTANCE",
            durationValue: round(seg.distanceMeters / 1609.34, 3),
            ...targetsOrOpen(intP),
          });
        }
        if (c < repeatCount - 1 && recMinutes != null && recMinutes > 0) {
          out.push({
            stepOrder: order++,
            title: "Recovery",
            durationType: "TIME",
            durationValue: recMinutes,
            ...targetsOrOpen(recPace),
          });
        }
      }
      if (cooldownM > 0) {
        out.push({
          stepOrder: order++,
          title: "Cooldown",
          durationType: "DISTANCE",
          durationValue: cooldownM,
          ...openBookendStepFields(),
        });
      }
      if (out.length > 0) return out;
    }

    if (isIntervalWorkSegmentList(ij)) {
      const flatRepRecovery = betweenRepRecoveryForMaterialization({
        recoveryDurationSeconds: entry.recoveryDurationSeconds ?? null,
        recoveryDistanceMeters: entry.recoveryDistanceMeters ?? null,
      });
      const warmupM = entry.warmupMiles ?? round(totalMiles * 0.15, 2);
      const cooldownM = entry.cooldownMiles ?? round(totalMiles * 0.15, 2);
      const recPace = resolveCataloguePaceSecPerMile({
        paceKey: "recoveryJog",
        legacyOffsetSecPerMile: entry.recoveryPaceOffsetSecPerMile,
        ctx: paceCtx,
      });
      const flat: { dm: number; off: number | null | undefined; paceKey?: string | null }[] = [];
      for (const seg of ij) {
        const n = Math.max(1, Math.round(seg.reps ?? 1));
        for (let r = 0; r < n; r++) {
          const row = seg as {
            distanceMeters: number;
            paceOffsetSecPerMile?: number | null;
            paceKey?: string | null;
          };
          flat.push({ dm: row.distanceMeters, off: row.paceOffsetSecPerMile, paceKey: row.paceKey });
        }
      }
      let order = 1;
      const out: WorkoutStep[] = [];
      if (warmupM > 0) {
        out.push({
          stepOrder: order++,
          title: "Warmup",
          durationType: "DISTANCE",
          durationValue: warmupM,
          ...openBookendStepFields(),
        });
      }
      for (let i = 0; i < flat.length; i++) {
        if (i > 0) {
          order = appendBetweenRepRecoveryStep(out, order, flatRepRecovery, recPace);
        }
        const intP = resolveSegmentPaceSecPerMile(
          { paceOffsetSecPerMile: flat[i]!.off, paceKey: flat[i]!.paceKey },
          paceCtx
        );
        out.push({
          stepOrder: order++,
          title: "Interval",
          durationType: "DISTANCE",
          durationValue: round(flat[i]!.dm / 1609.34, 3),
          ...targetsOrOpen(intP),
        });
      }
      if (cooldownM > 0) {
        out.push({
          stepOrder: order++,
          title: "Cooldown",
          durationType: "DISTANCE",
          durationValue: cooldownM,
          ...openBookendStepFields(),
        });
      }
      return out;
    }
  }

  if (type === "Race") {
    const pace = resolveCataloguePaceSecPerMile({
      paceKey: "fiveKPace",
      legacyOffsetSecPerMile: entry.workPaceOffsetSecPerMile,
      ctx: paceCtx,
    });
    return [
      {
        stepOrder: 1,
        title: "Race",
        durationType: "DISTANCE",
        durationValue: round(totalMiles, 2),
        ...targetsOrOpen(pace),
      },
    ];
  }

  const reps = entry.workBaseReps ?? 6;
  const repMiles = (entry.workBaseRepMeters ?? 800) / 1609.34;
  const legacyRepRecovery = betweenRepRecoveryForMaterialization({
    recoveryDurationSeconds: entry.recoveryDurationSeconds ?? null,
    recoveryDistanceMeters: entry.recoveryDistanceMeters ?? null,
  });
  const warmupM = entry.warmupMiles ?? round(totalMiles * 0.15, 2);
  const cooldownM = entry.cooldownMiles ?? round(totalMiles * 0.15, 2);
  const intPace = resolveCataloguePaceSecPerMile({
    paceKey: "threshold",
    legacyOffsetSecPerMile: entry.workBasePaceOffsetSecPerMile,
    ctx: paceCtx,
  });
  const recPace = resolveCataloguePaceSecPerMile({
    paceKey: "recoveryJog",
    legacyOffsetSecPerMile: entry.recoveryPaceOffsetSecPerMile,
    ctx: paceCtx,
  });

  let order = 1;
  const out: WorkoutStep[] = [];
  if (warmupM > 0) {
    out.push({
      stepOrder: order++,
      title: "Warmup",
      durationType: "DISTANCE",
      durationValue: warmupM,
      ...openBookendStepFields(),
    });
  }
  for (let i = 0; i < reps; i++) {
    out.push({
      stepOrder: order++,
      title: "Interval",
      durationType: "DISTANCE",
      durationValue: round(repMiles, 3),
      ...targetsOrOpen(intPace),
    });
    order = appendBetweenRepRecoveryStep(out, order, legacyRepRecovery, recPace);
  }
  if (cooldownM > 0) {
    out.push({
      stepOrder: order++,
      title: "Cooldown",
      durationType: "DISTANCE",
      durationValue: cooldownM,
      ...openBookendStepFields(),
    });
  }
  return out;
}

// --- Fallback: workout type + miles + zones (standalone generate routes; no catalogue row) ---

export interface SegmentDescriptor {
  title: string;
  durationType: "DISTANCE" | "TIME";
  durationValue: number;
  paceZone: PaceZone;
  repeatCount?: number;
}

/** 800m in miles */
const M800_FALLBACK = 0.4971;
/** 400m in miles */
const M400_FALLBACK = 0.24855;

function easyDescriptorList(
  totalMiles: number,
  _paces: TrainingPaces
): SegmentDescriptor[] {
  return [
    {
      title: "Easy Run",
      durationType: "DISTANCE",
      durationValue: round(totalMiles, 2),
      paceZone: "easy",
    },
  ];
}

function tempoDescriptorList(
  totalMiles: number,
  _paces: TrainingPaces
): SegmentDescriptor[] {
  return [
    {
      title: "Warmup",
      durationType: "DISTANCE",
      durationValue: round(totalMiles * 0.15, 2),
      paceZone: "easy",
    },
    {
      title: "Tempo",
      durationType: "DISTANCE",
      durationValue: round(totalMiles * 0.7, 2),
      paceZone: "tempo",
    },
    {
      title: "Cooldown",
      durationType: "DISTANCE",
      durationValue: round(totalMiles * 0.15, 2),
      paceZone: "easy",
    },
  ];
}

function longRunDescriptorList(
  totalMiles: number,
  _paces: TrainingPaces
): SegmentDescriptor[] {
  return [
    {
      title: "Long Run",
      durationType: "DISTANCE",
      durationValue: round(totalMiles, 2),
      paceZone: "longRun",
    },
  ];
}

function raceDayDescriptorList(
  totalMiles: number,
  _paces: TrainingPaces
): SegmentDescriptor[] {
  const warmup = round(
    Math.min(Math.max(totalMiles * 0.05, 0.5), 2),
    2
  );
  const cooldown = round(
    Math.min(Math.max(totalMiles * 0.02, 0), 1),
    2
  );
  const main = round(totalMiles - warmup - cooldown, 2);
  if (main < 0.25) {
    return [
      {
        title: "Race",
        durationType: "DISTANCE",
        durationValue: round(totalMiles, 2),
        paceZone: "marathon",
      },
    ];
  }
  const segs: SegmentDescriptor[] = [
    {
      title: "Warm-up",
      durationType: "DISTANCE",
      durationValue: warmup,
      paceZone: "easy",
    },
    {
      title: "Race",
      durationType: "DISTANCE",
      durationValue: main,
      paceZone: "marathon",
    },
  ];
  if (cooldown > 0) {
    segs.push({
      title: "Easy jog / walk",
      durationType: "DISTANCE",
      durationValue: cooldown,
      paceZone: "easy",
    });
  }
  return segs;
}

function intervalsDescriptorList(
  totalMiles: number,
  _paces: TrainingPaces
): SegmentDescriptor[] {
  const warmupMiles = round(totalMiles * 0.15, 2);
  const cooldownMiles = round(totalMiles * 0.15, 2);
  const numReps = 6;
  const intervalMiles = M800_FALLBACK;
  const recoveryMiles = M400_FALLBACK;
  const reps: SegmentDescriptor[] = [];
  for (let i = 0; i < numReps; i++) {
    reps.push({
      title: "Interval",
      durationType: "DISTANCE",
      durationValue: round(intervalMiles, 2),
      paceZone: "interval",
    });
    reps.push({
      title: "Recovery",
      durationType: "DISTANCE",
      durationValue: round(recoveryMiles, 2),
      paceZone: "recovery",
    });
  }
  return [
    {
      title: "Warmup",
      durationType: "DISTANCE",
      durationValue: warmupMiles,
      paceZone: "easy",
    },
    ...reps,
    {
      title: "Cooldown",
      durationType: "DISTANCE",
      durationValue: cooldownMiles,
      paceZone: "easy",
    },
  ];
}

const TEMPLATE_BY_TYPE: Record<
  string,
  (totalMiles: number, paces: TrainingPaces) => SegmentDescriptor[]
> = {
  Easy: easyDescriptorList,
  Tempo: tempoDescriptorList,
  LongRun: longRunDescriptorList,
  Race: raceDayDescriptorList,
  Intervals: intervalsDescriptorList,
};

export type FallbackWorkoutTemplateKey = keyof typeof TEMPLATE_BY_TYPE;

/** Segment descriptors for a workout type + total miles (used by gofast/ai generate). */
export function getTemplateSegments(
  workoutType: string,
  totalMiles: number,
  paces: TrainingPaces
): SegmentDescriptor[] {
  const key = workoutType in TEMPLATE_BY_TYPE ? workoutType : "Easy";
  const fn = TEMPLATE_BY_TYPE[key as FallbackWorkoutTemplateKey] ?? easyDescriptorList;
  return fn(totalMiles, paces);
}

/** Convert descriptors to workout steps with pace targets (sec/km). */
export function descriptorsToWorkoutSteps(
  descriptors: SegmentDescriptor[],
  paces: TrainingPaces
): WorkoutStep[] {
  const zoneToSecPerMile = (zone: PaceZone): number => {
    switch (zone) {
      case "easy":
        return paces.easy;
      case "longRun":
        return paces.longRun;
      case "marathon":
        return paces.marathon;
      case "tempo":
        return paces.tempo;
      case "interval":
        return paces.interval;
      case "speed":
        return paces.speed;
      case "recovery":
        return paces.recovery;
      default:
        return paces.easy;
    }
  };

  return descriptors.map((d, i) => {
    const base = {
      stepOrder: i + 1,
      title: d.title,
      durationType: d.durationType,
      durationValue: d.durationValue,
      repeatCount: d.repeatCount,
    };
    if (isBookendSegmentTitle(d.title)) {
      return base;
    }
    const secPerMile = zoneToSecPerMile(d.paceZone);
    const target = paceTargetFromSecondsPerMile(secPerMile);
    return {
      ...base,
      targets: [target],
    };
  });
}
