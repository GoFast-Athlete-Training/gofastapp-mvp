/**
 * Roll up structured workout segments for UI totals (vs plan-level day mileage).
 */

export type SegmentLike = {
  stepOrder: number;
  durationType: "DISTANCE" | "TIME" | string;
  durationValue: number;
  repeatCount?: number | null;
  recoveryDurationType?: string | null;
  recoveryDurationValue?: number | null;
  title?: string;
  intensity?: string | null;
  targets?: unknown;
};

/** Miles → meters (matches Garmin conversion in lib/garmin-workouts/types). */
export const SEGMENT_METERS_PER_MILE = 1609.34;

/** Standard track rep lengths — only these display as meters (not ~3 mi MP blocks). */
export const STANDARD_TRACK_REP_METERS = [
  100, 200, 400, 600, 800, 1000, 1200, 1500, 1600, 2000, 3000, 5000,
] as const;

function isWholeNumber(value: number): boolean {
  return Number.isFinite(value) && Math.abs(value - Math.round(value)) < 1e-9;
}

/**
 * Heal corrupted segment rows where meters were written into durationValue (miles column).
 * Whole-number values matching standard track rep lengths are reinterpreted as meters.
 */
export function normalizeStoredDistanceMiles(miles: number): number {
  if (!Number.isFinite(miles) || miles <= 0) return miles;
  if (!isWholeNumber(miles)) return miles;
  const asInt = Math.round(miles);
  if ((STANDARD_TRACK_REP_METERS as readonly number[]).includes(asInt)) {
    return asInt / SEGMENT_METERS_PER_MILE;
  }
  return miles;
}

function isStandardTrackRepMeters(meters: number): boolean {
  if (!Number.isFinite(meters) || meters <= 0) return false;
  for (const target of STANDARD_TRACK_REP_METERS) {
    const relErr = Math.abs(meters - target) / target;
    if (relErr <= 0.005) return true;
  }
  const grid = Math.round(meters / 50) * 50;
  if (grid > 0) {
    const relErr = Math.abs(meters - grid) / grid;
    if (relErr <= 0.005) return true;
  }
  return false;
}

/**
 * Human-readable distance for RUN prescriptions: show meters when the value matches a standard track rep length.
 * Otherwise show miles, preserving tenths when the value is not effectively a whole mile.
 */
function formatMilesWithOptionalTenth(miles: number): string {
  const roundedTenth = Math.round(miles * 10) / 10;
  if (Math.abs(roundedTenth - Math.round(roundedTenth)) < 1e-9) {
    return `${Math.round(roundedTenth)} mi`;
  }
  return `${roundedTenth.toFixed(1)} mi`;
}

export function formatSegmentDistance(miles: number): string {
  if (!Number.isFinite(miles) || miles < 0) return "—";
  const normalizedMiles = normalizeStoredDistanceMiles(miles);
  const meters = normalizedMiles * SEGMENT_METERS_PER_MILE;
  if (isStandardTrackRepMeters(meters)) {
    const match = STANDARD_TRACK_REP_METERS.find(
      (target) => Math.abs(meters - target) / target <= 0.005
    );
    if (match) return `${match}m`;
  }
  return formatMilesWithOptionalTenth(normalizedMiles);
}

/** DISTANCE → formatted distance; TIME → rounded minutes. */
export function formatSegmentDuration(seg: SegmentLike): string {
  if (seg.durationType === "TIME") {
    const min = Number(seg.durationValue);
    if (!Number.isFinite(min) || min < 0) return "—";
    if (min >= 60 && min % 1 !== 0) return `${min.toFixed(1)} min`;
    return `${Math.round(min)} min`;
  }
  return formatSegmentDistance(Number(seg.durationValue));
}

export function isRecoveryTitle(title: string): boolean {
  const t = title.toLowerCase();
  return (
    t.includes("recovery") ||
    /\bjog\b/.test(t) ||
    t.includes("jog between") ||
    /\brest\b/.test(t)
  );
}

export type SegmentDisplayGroup<T extends SegmentLike = SegmentLike> = {
  work: T;
  recovery?: T;
  /** Repeats when flat per-rep DB rows were collapsed for display (not stored on work row). */
  flatRepeatCount?: number;
  /** Full work cycle for multi-step blockRepeat materialization (e.g. tempo A + tempo B). */
  cycleSteps?: T[];
  /** Recovery shown once between repetitions of the cycle. */
  betweenRepeatsRecovery?: T;
};

/** Miles → meters for editable inputs; snaps to 50m track reps like formatSegmentDistance. */
export function milesToDisplayMeters(miles: number): number {
  if (!Number.isFinite(miles) || miles <= 0) return 0;
  const normalizedMiles = normalizeStoredDistanceMiles(miles);
  const meters = normalizedMiles * SEGMENT_METERS_PER_MILE;
  if (isStandardTrackRepMeters(meters)) {
    const match = STANDARD_TRACK_REP_METERS.find(
      (target) => Math.abs(meters - target) / target <= 0.005
    );
    if (match) return match;
  }
  return Math.round(meters);
}

function normalizeTargetsForRepeatMatch(targets: unknown): string {
  if (targets == null) return "";
  if (!Array.isArray(targets)) return JSON.stringify(targets);
  const parts = targets
    .map((t) => {
      if (!t || typeof t !== "object") return String(t);
      const o = t as Record<string, unknown>;
      const type = String(o.type ?? "").toUpperCase();
      if (type === "PACE") {
        const vl = Number(o.valueLow ?? o.value);
        const vh = Number(o.valueHigh ?? o.value ?? o.valueLow);
        if (Number.isFinite(vl) && Number.isFinite(vh)) {
          return `PACE:${Math.min(vl, vh)}:${Math.max(vl, vh)}`;
        }
        if (Number.isFinite(vl)) return `PACE:${vl}:${vl}`;
      }
      if (type === "HEART_RATE" || type === "HEARTRATE") {
        const vl = Number(o.valueLow);
        const vh = Number(o.valueHigh);
        if (Number.isFinite(vl) && Number.isFinite(vh)) {
          return `HR:${Math.min(vl, vh)}:${Math.max(vl, vh)}`;
        }
      }
      return JSON.stringify(t);
    })
    .sort();
  return parts.join("|");
}

/** Strip trailing step numbers so "Interval 1" and "Interval 2" match for grouping. */
export function normalizeSegmentTitleForRepeatMatch(title: string): string {
  return title.trim().toLowerCase().replace(/\s+\d+$/, "").trim();
}

export function segmentsMatchForRepeat(a: SegmentLike, b: SegmentLike): boolean {
  const titleA = normalizeSegmentTitleForRepeatMatch(a.title ?? "");
  const titleB = normalizeSegmentTitleForRepeatMatch(b.title ?? "");
  if (titleA !== titleB) return false;
  if (a.durationType !== b.durationType) return false;
  const da = Number(a.durationValue);
  const db = Number(b.durationValue);
  if (!Number.isFinite(da) || !Number.isFinite(db)) return false;
  if (Math.abs(da - db) >= 1e-5) return false;
  return normalizeTargetsForRepeatMatch(a.targets) === normalizeTargetsForRepeatMatch(b.targets);
}

function cyclesMatchForRepeat(a: SegmentLike[], b: SegmentLike[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((seg, i) => segmentsMatchForRepeat(seg, b[i]!));
}

function isBookendTitle(title: string): boolean {
  const t = title.toLowerCase();
  return t.includes("warm") || t.includes("cool");
}

function tryCollapseMultiStepRepeatCycle<T extends SegmentLike>(
  segmentsInOrder: T[],
  start: number
): {
  cycleSteps: T[];
  repeatCount: number;
  betweenRepeatsRecovery?: T;
  trailingRecovery?: T;
  nextIndex: number;
} | null {
  const first = segmentsInOrder[start];
  if (!first || isRecoveryTitle(first.title ?? "") || isBookendTitle(first.title ?? "")) {
    return null;
  }

  const remaining = segmentsInOrder.length - start;
  const maxCycleLen = Math.min(8, Math.floor(remaining / 2));
  if (maxCycleLen < 1) return null;

  for (let windowLen = 2; windowLen <= maxCycleLen; windowLen++) {
    const cycle = segmentsInOrder.slice(start, start + windowLen);
    if (cycle.some((s) => isRecoveryTitle(s.title ?? ""))) continue;

    let repeatCount = 1;
    let idx = start + windowLen;
    let betweenRepeatsRecovery: T | undefined;

    while (idx < segmentsInOrder.length) {
      const maybeRecovery = segmentsInOrder[idx];
      if (maybeRecovery && isRecoveryTitle(maybeRecovery.title ?? "")) {
        const nextStart = idx + 1;
        if (nextStart + windowLen > segmentsInOrder.length) break;
        const nextCycle = segmentsInOrder.slice(nextStart, nextStart + windowLen);
        if (!cyclesMatchForRepeat(cycle, nextCycle)) break;
        if (!betweenRepeatsRecovery) betweenRepeatsRecovery = maybeRecovery;
        else if (!segmentsMatchForRepeat(betweenRepeatsRecovery, maybeRecovery)) break;
        repeatCount++;
        idx = nextStart + windowLen;
        continue;
      }

      if (idx + windowLen > segmentsInOrder.length) break;
      const nextCycle = segmentsInOrder.slice(idx, idx + windowLen);
      if (!cyclesMatchForRepeat(cycle, nextCycle)) break;
      repeatCount++;
      idx += windowLen;
    }

    if (repeatCount < 2) continue;

    let trailingRecovery: T | undefined;
    const maybeTrailing = segmentsInOrder[idx];
    if (maybeTrailing && isRecoveryTitle(maybeTrailing.title ?? "")) {
      trailingRecovery = maybeTrailing;
      idx++;
    }

    return {
      cycleSteps: cycle,
      repeatCount,
      betweenRepeatsRecovery,
      trailingRecovery,
      nextIndex: idx,
    };
  }

  return null;
}

/** Effective repeat count for a display group (stored repeatCount or collapsed flat reps). */
export function effectiveRepeatCount(group: SegmentDisplayGroup): number {
  const stored = group.work.repeatCount;
  if (stored != null && stored > 1) return stored;
  if (group.flatRepeatCount != null && group.flatRepeatCount > 1) return group.flatRepeatCount;
  return 1;
}

export function tryCollapseAlternatingWorkRecovery<T extends SegmentLike>(
  segmentsInOrder: T[],
  start: number
): { workCount: number; recovery?: T; nextIndex: number } | null {
  const work = segmentsInOrder[start];
  if (!work || isRecoveryTitle(work.title ?? "")) return null;

  let workCount = 0;
  let recovery: T | undefined;
  let i = start;

  while (i < segmentsInOrder.length) {
    const w = segmentsInOrder[i];
    if (!w || isRecoveryTitle(w.title ?? "")) break;
    if (workCount > 0 && !segmentsMatchForRepeat(work, w)) break;

    workCount++;
    const r = segmentsInOrder[i + 1];
    if (r && isRecoveryTitle(r.title ?? "")) {
      if (!recovery) recovery = r;
      else if (!segmentsMatchForRepeat(recovery, r)) break;
      i += 2;
      continue;
    }
    i += 1;
    break;
  }

  if (workCount <= 1) return null;
  return { workCount, recovery, nextIndex: i };
}

/**
 * Legacy persist shape: repeatCount on leg 1 only + sibling cycle legs (e.g. Easy 6× + Steady).
 * Re-group before single-leg repeatCount handling so multi-step blocks display and Garmin correctly.
 */
function tryRegroupLegacyCollapsedMultiStep<T extends SegmentLike>(
  segmentsInOrder: T[],
  start: number
): {
  cycleSteps: T[];
  repeatCount: number;
  nextIndex: number;
} | null {
  const work = segmentsInOrder[start];
  if (!work || isRecoveryTitle(work.title ?? "") || isBookendTitle(work.title ?? "")) {
    return null;
  }
  const storedReps = work.repeatCount ?? 1;
  if (storedReps <= 1) return null;

  const remainingAfterWork = segmentsInOrder.length - start - 1;
  if (remainingAfterWork < 1) return null;

  const maxCycleLen = Math.min(8, remainingAfterWork + 1);
  for (let windowLen = 2; windowLen <= maxCycleLen; windowLen++) {
    const tail = segmentsInOrder.slice(start + 1, start + windowLen);
    if (tail.length < windowLen - 1) continue;
    if (tail.some((s) => isRecoveryTitle(s.title ?? ""))) continue;
    if (tail.some((s) => (s.repeatCount ?? 1) > 1)) continue;

    const cycleSteps = [work, ...tail].map(
      (s) => ({ ...s, repeatCount: null }) as T
    );

    return {
      cycleSteps,
      repeatCount: storedReps,
      nextIndex: start + windowLen,
    };
  }

  return null;
}

/** Pair repeat blocks with the following recovery row when titles match (catalogue materialization pattern). */
export function groupSegmentsForDisplay<T extends SegmentLike>(
  segments: T[]
): SegmentDisplayGroup<T>[] {
  const sorted = [...segments].sort((a, b) => a.stepOrder - b.stepOrder);
  return groupSegmentsInDisplayOrder(sorted);
}

export function segmentHasPaceTarget(seg: SegmentLike): boolean {
  const targets = seg.targets;
  if (!targets || !Array.isArray(targets)) return false;
  return targets.some((t) => String(t.type ?? "").toUpperCase() === "PACE");
}

/** Pair detection for merging repeat work + following recovery (same rules as grouping). */
function isRecoverySegment(seg: SegmentLike): boolean {
  if ((seg.intensity ?? "").toUpperCase() === "RECOVERY") return true;
  return isRecoveryTitle(seg.title ?? "");
}

export function isPairRecovery(work: SegmentLike, maybeRecovery: SegmentLike): boolean {
  const reps = work.repeatCount != null && work.repeatCount > 1 ? work.repeatCount : 1;
  return (
    reps > 1 &&
    isRecoverySegment(maybeRecovery) &&
    !isRecoverySegment(work) &&
    (maybeRecovery.repeatCount == null || maybeRecovery.repeatCount <= 1)
  );
}

/** Group segments without re-sorting — use when order comes from quick-reorder or API order. */
export function groupSegmentsInDisplayOrder<T extends SegmentLike>(
  segmentsInOrder: T[]
): SegmentDisplayGroup<T>[] {
  const out: SegmentDisplayGroup<T>[] = [];
  let i = 0;

  while (i < segmentsInOrder.length) {
    const work = segmentsInOrder[i]!;

    if (i > 0 && isPairRecovery(segmentsInOrder[i - 1]!, work)) {
      i++;
      continue;
    }

    const legacyMulti = tryRegroupLegacyCollapsedMultiStep(segmentsInOrder, i);
    if (legacyMulti) {
      out.push({
        work: legacyMulti.cycleSteps[0]!,
        flatRepeatCount: legacyMulti.repeatCount,
        cycleSteps: legacyMulti.cycleSteps,
      });
      i = legacyMulti.nextIndex;
      continue;
    }

    if (work.repeatCount != null && work.repeatCount > 1) {
      const next = segmentsInOrder[i + 1];
      const recovery = next && isPairRecovery(work, next) ? next : undefined;
      out.push({ work, recovery });
      i += recovery ? 2 : 1;
      continue;
    }

    const multiStep = tryCollapseMultiStepRepeatCycle(segmentsInOrder, i);
    if (multiStep) {
      out.push({
        work: multiStep.cycleSteps[0]!,
        flatRepeatCount: multiStep.repeatCount,
        cycleSteps: multiStep.cycleSteps,
        betweenRepeatsRecovery: multiStep.betweenRepeatsRecovery,
      });
      if (multiStep.trailingRecovery) {
        out.push({ work: multiStep.trailingRecovery });
      }
      i = multiStep.nextIndex;
      continue;
    }

    const alt = tryCollapseAlternatingWorkRecovery(segmentsInOrder, i);
    if (alt) {
      out.push({ work, recovery: alt.recovery, flatRepeatCount: alt.workCount });
      i = alt.nextIndex;
      continue;
    }

    if (!isRecoveryTitle(work.title ?? "")) {
      let count = 1;
      let j = i + 1;
      while (j < segmentsInOrder.length) {
        const nextSeg = segmentsInOrder[j]!;
        if (isRecoveryTitle(nextSeg.title ?? "")) break;
        if (!segmentsMatchForRepeat(work, nextSeg)) break;
        count++;
        j++;
      }
      if (count > 1) {
        out.push({ work, flatRepeatCount: count });
        i = j;
        continue;
      }
    }

    const next = segmentsInOrder[i + 1];
    const recovery = next && isPairRecovery(work, next) ? next : undefined;
    out.push({ work, recovery });
    i += recovery ? 2 : 1;
  }

  return out;
}

/** True when the group represents a multi-step repeat block (e.g. tempo A + tempo B × N). */
export function isMultiStepRepeatGroup(group: SegmentDisplayGroup): boolean {
  const steps = group.cycleSteps;
  return steps != null && steps.length > 1 && effectiveRepeatCount(group) > 1;
}

/** Header label for a repeat block card. */
export function formatRepeatBlockLabel(group: SegmentDisplayGroup): string {
  return `Repeat ${effectiveRepeatCount(group)}×`;
}

/** Primary title for a display group row/card. */
export function displayGroupTitle(group: SegmentDisplayGroup): string {
  if (isMultiStepRepeatGroup(group)) return formatRepeatBlockLabel(group);
  return group.work.title?.trim() || "Workout part";
}

export type SegmentTitleContext = {
  workoutType?: string | null;
  paceAnchor?: string | null;
  catalogueName?: string | null;
};

function isMpSimulationContext(ctx?: SegmentTitleContext | null): boolean {
  const anchor = ctx?.paceAnchor?.trim().toLowerCase() ?? "";
  if (anchor === "mpsimulation") return true;
  const name = ctx?.catalogueName?.toLowerCase() ?? "";
  return (
    name.includes("marathon pace") ||
    name.includes("mp simulation") ||
    name.includes("goal marathon")
  );
}

/** Athlete-facing workout-part title (avoid raw "Work" / "Segment" in UI). */
export function humanizeSegmentTitle(
  title: string | null | undefined,
  workoutType?: string | null,
  context?: SegmentTitleContext | null
): string {
  const raw = title?.trim() || "";
  if (!raw) return "Step";
  const lower = raw.toLowerCase();
  const wt = workoutType ?? context?.workoutType ?? null;
  if (lower.includes("goal marathon") || lower.includes("marathon pace")) {
    return "Marathon pace";
  }
  if (lower === "work" || lower === "segment") {
    if (isMpSimulationContext(context ?? { workoutType: wt })) return "Marathon pace";
    switch (wt) {
      case "Intervals":
        return "Intervals";
      case "Tempo":
        return "Tempo";
      case "LongRun":
        return "Long run";
      case "Easy":
        return "Easy run";
      case "Race":
        return "Race";
      default:
        return "Main set";
    }
  }
  if (lower === "long run") {
    if (isMpSimulationContext(context ?? { workoutType: wt })) return "Marathon pace";
    return "Long run";
  }
  if (lower.includes("warm")) return "Warm-up";
  if (lower.includes("cool")) return "Cool-down";
  if (isRecoveryTitle(raw)) return "Recovery";
  if (lower.includes("interval")) return raw;
  if (lower.includes("tempo")) return "Tempo";
  return raw;
}

/** Group card title for plan-day / workout preview UI. */
export function humanDisplayGroupTitle(
  group: SegmentDisplayGroup,
  workoutType?: string | null,
  context?: SegmentTitleContext | null
): string {
  if (isMultiStepRepeatGroup(group)) return formatRepeatBlockLabel(group);
  const ctx: SegmentTitleContext = {
    workoutType: workoutType ?? context?.workoutType,
    paceAnchor: context?.paceAnchor,
    catalogueName: context?.catalogueName,
  };
  return humanizeSegmentTitle(group.work.title, workoutType, ctx);
}

/** Optional side tag for a plan step; null when redundant with the header. */
export function humanPlanStepSideTag(title: string): string | null {
  if (isRecoveryTitle(title)) return null;
  const lower = title.toLowerCase();
  if (lower.includes("warm") || lower.includes("cool")) return null;
  return "Run";
}

/** Human-readable distance/duration for a grouped segment row (includes × N when collapsed). */
export function formatGroupedSegmentDuration(group: SegmentDisplayGroup): string {
  if (isMultiStepRepeatGroup(group)) {
    return formatRepeatBlockLabel(group);
  }
  const duration = formatSegmentDuration(group.work);
  const reps = effectiveRepeatCount(group);
  if (reps > 1) return `${duration} × ${reps}`;
  return duration;
}

/** Recovery line for between-repetition rest on a repeat block. */
export function formatBetweenRepeatsRecoveryLabel(group: SegmentDisplayGroup): string | null {
  const rec = group.betweenRepeatsRecovery;
  if (rec) return `Between repeats: ${formatSegmentDuration(rec)}`;
  const work = group.work;
  const reps = effectiveRepeatCount(group);
  if (
    reps > 1 &&
    work.recoveryDurationType &&
    work.recoveryDurationValue != null &&
    work.recoveryDurationValue > 0
  ) {
    return `Between repeats: ${formatSegmentDuration({
      stepOrder: work.stepOrder,
      durationType: work.recoveryDurationType === "TIME" ? "TIME" : "DISTANCE",
      durationValue: work.recoveryDurationValue,
      repeatCount: null,
      title: "Recovery",
    })}`;
  }
  if (group.recovery) {
    return `Between repeats: ${formatSegmentDuration(group.recovery)}`;
  }
  return null;
}

/**
 * Collapse flat per-rep rows (Interval 1, Recovery 1, …) into editor/Garmin-canonical rows
 * with repeatCount and inline recovery when work+rest repeats are identical.
 */
export function collapseFlatSegmentsForEditor<T extends SegmentLike>(
  segmentsInOrder: T[]
): T[] {
  const sorted = [...segmentsInOrder].sort(
    (a, b) => (a.stepOrder ?? 0) - (b.stepOrder ?? 0)
  );
  const groups = groupSegmentsInDisplayOrder(sorted);
  const out: T[] = [];
  let stepOrder = 1;

  for (const g of groups) {
    const reps = effectiveRepeatCount(g);
    if (isMultiStepRepeatGroup(g) && g.cycleSteps && g.cycleSteps.length > 1) {
      for (let r = 0; r < reps; r++) {
        for (const step of g.cycleSteps) {
          out.push({
            ...step,
            stepOrder: stepOrder++,
            repeatCount: null,
          } as T);
        }
        if (r < reps - 1 && g.betweenRepeatsRecovery) {
          out.push({
            ...g.betweenRepeatsRecovery,
            stepOrder: stepOrder++,
            repeatCount: null,
          } as T);
        }
      }
      continue;
    }

    const rec = g.recovery ?? g.betweenRepeatsRecovery;
    const work = { ...g.work } as T & {
      repeatCount?: number | null;
      recoveryDurationType?: string | null;
      recoveryDurationValue?: number | null;
    };
    work.stepOrder = stepOrder++;
    if (reps > 1) {
      work.repeatCount = reps;
      if (rec && segmentHasPaceTarget(rec)) {
        out.push(work as T);
        out.push({ ...rec, stepOrder: stepOrder++ } as T);
        continue;
      }
      if (rec) {
        work.recoveryDurationType = rec.durationType;
        work.recoveryDurationValue = Number(rec.durationValue);
      }
    } else if (g.work.repeatCount != null && g.work.repeatCount > 1) {
      work.repeatCount = g.work.repeatCount;
      if (g.work.recoveryDurationType && g.work.recoveryDurationValue != null) {
        work.recoveryDurationType = g.work.recoveryDurationType;
        work.recoveryDurationValue = g.work.recoveryDurationValue;
      } else if (rec && segmentHasPaceTarget(rec)) {
        out.push(work as T);
        out.push({ ...rec, stepOrder: stepOrder++ } as T);
        continue;
      } else if (rec) {
        work.recoveryDurationType = rec.durationType;
        work.recoveryDurationValue = Number(rec.durationValue);
      }
    }
    out.push(work as T);
    if (rec && reps <= 1 && !(g.work.repeatCount != null && g.work.repeatCount > 1)) {
      out.push({ ...rec, stepOrder: stepOrder++ } as T);
    }
  }

  return out;
}

/**
 * Collapse flat materialized reps into canonical rows with repeatCount for Garmin assembly.
 * UI stays grouped via groupSegmentsInDisplayOrder; Garmin push calls this first.
 */
export function expandSegmentsForGarminPush<T extends SegmentLike>(
  segmentsInOrder: T[]
): Array<T & { stepOrder: number; repeatCount?: number | null }> {
  const groups = groupSegmentsInDisplayOrder(segmentsInOrder);
  const out: Array<T & { stepOrder: number; repeatCount?: number | null }> = [];
  let stepOrder = 1;

  for (const g of groups) {
    const reps = effectiveRepeatCount(g);
    if (reps > 1 && g.cycleSteps != null && g.cycleSteps.length > 1) {
      out.push({
        ...g.cycleSteps[0],
        stepOrder,
        repeatCount: reps,
      });
      stepOrder++;
      for (let si = 1; si < g.cycleSteps.length; si++) {
        out.push({
          ...g.cycleSteps[si]!,
          stepOrder,
          repeatCount: 1,
        });
        stepOrder++;
      }
      if (g.betweenRepeatsRecovery) {
        out.push({
          ...g.betweenRepeatsRecovery,
          stepOrder,
          repeatCount: 1,
        });
        stepOrder++;
      }
      continue;
    }
    if (reps > 1) {
      out.push({
        ...g.work,
        stepOrder,
        repeatCount: reps,
      });
      stepOrder++;
      if (g.recovery) {
        out.push({
          ...g.recovery,
          stepOrder,
          repeatCount: 1,
        });
        stepOrder++;
      }
      continue;
    }

    out.push({ ...g.work, stepOrder, repeatCount: g.work.repeatCount ?? null });
    stepOrder++;
    if (g.recovery) {
      out.push({ ...g.recovery, stepOrder, repeatCount: g.recovery.repeatCount ?? null });
      stepOrder++;
    }
  }

  return out;
}

export type StructuredTotals = {
  /** Sum of distance-based steps (each step: miles × repeats) */
  miles: number;
  /** Sum of time-based steps (each step: minutes × repeats) */
  minutes: number;
};

export function structuredSegmentTotals(segments: SegmentLike[]): StructuredTotals {
  let miles = 0;
  let minutes = 0;
  const sorted = [...segments].sort((a, b) => a.stepOrder - b.stepOrder);
  for (const s of sorted) {
    const reps =
      s.repeatCount != null && s.repeatCount > 1 ? s.repeatCount : 1;
    const dur = Number(s.durationValue);
    if (!Number.isFinite(dur) || dur < 0) continue;
    if (s.durationType === "DISTANCE") miles += dur * reps;
    else minutes += dur * reps;
  }
  return { miles, minutes };
}

/** Short label for segment role from title / position (Garmin-style steps). */
export function segmentStructureBadge(
  title: string,
  indexZeroBased: number,
  totalSegments: number
): string | null {
  const t = title.toLowerCase();
  if (t.includes("warm")) return "Warm-up";
  if (t.includes("cool")) return "Cool-down";
  if (t.includes("recovery") && totalSegments > 1) return "Recovery";
  if (
    t.includes("main") ||
    t.includes("interval") ||
    t.includes("tempo") ||
    t.includes("steady") ||
    t.includes("hard") ||
    t.includes("on") /* "2 mi on" */
  ) {
    return "Main piece";
  }
  if (indexZeroBased === 0 && totalSegments > 1) return "Opening";
  if (indexZeroBased === totalSegments - 1 && totalSegments > 1) return "Closing";
  return null;
}

export function formatStructuredMilesTotal(miles: number): string | null {
  if (!Number.isFinite(miles) || miles <= 0) return null;
  return formatMilesWithOptionalTenth(miles);
}

export function formatStructuredMinutesTotal(minutes: number): string | null {
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  if (minutes >= 60) {
    const h = Math.floor(minutes / 60);
    const m = Math.round(minutes % 60);
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${Math.round(minutes)} min`;
}
