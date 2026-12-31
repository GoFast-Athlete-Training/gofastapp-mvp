/**
 * Easy / LongRun segment cleanup: drop invented bookends, merge only generic WU + one work + CD.
 */

export type EasyLongNormalizableSegment = {
  stepOrder?: number;
  title: string;
  durationType: string;
  durationValue: number;
  targets?: Array<{ type?: string; valueLow?: number; valueHigh?: number }>;
  repeatCount?: number | null;
  recoveryDurationType?: string | null;
  recoveryDurationValue?: number | null;
  notes?: string | null;
};

export function sourceWantsBookends(text: string | undefined): boolean {
  if (!text?.trim()) return false;
  return /\bwarm[-\s]?up\b|\bcool[-\s]?down\b|\bwu\b|\bcd\b/i.test(text);
}

export function sourceWantsProgressive(text: string | undefined): boolean {
  if (!text?.trim()) return false;
  return /\bprogressive\b/i.test(text);
}

export function sourceWantsStructuredStandalone(text: string | undefined): boolean {
  return sourceWantsBookends(text) || sourceWantsProgressive(text);
}

export function isBookendTitle(title: string): boolean {
  const t = title.toLowerCase();
  return t.includes("warm") || t.includes("cool");
}

function isEasyOrLongWorkoutType(workoutType: string): boolean {
  const wt = workoutType.trim();
  return wt === "Easy" || wt === "LongRun";
}

function sumDistanceMiles<T extends EasyLongNormalizableSegment>(segments: T[]): number {
  return segments.reduce((sum, s) => {
    if (String(s.durationType).toUpperCase() !== "DISTANCE") return sum;
    const v = Number(s.durationValue);
    return sum + (Number.isFinite(v) && v > 0 ? v : 0);
  }, 0);
}

function segmentHasPaceTarget(seg: EasyLongNormalizableSegment): boolean {
  const targets = seg.targets ?? [];
  return targets.some((t) => String(t.type ?? "").toUpperCase() === "PACE");
}

function workSegments<T extends EasyLongNormalizableSegment>(segments: T[]): T[] {
  return segments.filter((s) => !isBookendTitle(s.title));
}

/** Drop Warmup/Cooldown rows when the source text never mentioned bookends. */
export function stripInventedBookends<T extends EasyLongNormalizableSegment>(
  segments: T[],
  workoutType: string,
  sourceText: string
): T[] {
  if (!isEasyOrLongWorkoutType(workoutType)) return segments;
  if (sourceWantsStructuredStandalone(sourceText)) return segments;
  const hasBookendRow = segments.some((s) => isBookendTitle(s.title));
  if (!hasBookendRow) return segments;
  return segments.filter((s) => !isBookendTitle(s.title));
}

/**
 * Merge bookends + exactly one work block into one easy/long distance segment.
 * Never merge when 2+ non-bookend work segments exist (multi-paced easy runs stay split).
 */
export function mergeEasyLongSingleWorkBlock<T extends EasyLongNormalizableSegment>(
  segments: T[],
  workoutType: string,
  sourceText: string
): T[] {
  if (!isEasyOrLongWorkoutType(workoutType)) return segments;
  if (segments.length <= 1) return segments;
  if (sourceWantsStructuredStandalone(sourceText)) return segments;

  const work = workSegments(segments);
  if (work.length !== 1) return segments;

  const totalMi = sumDistanceMiles(segments);
  if (!(totalMi > 0)) return segments;

  const paced = work.find(segmentHasPaceTarget) ?? work[0];
  const title = workoutType.trim() === "LongRun" ? "Long Run" : "Easy Run";

  return [
    {
      ...paced,
      stepOrder: 1,
      title,
      durationType: "DISTANCE",
      durationValue: Math.round(totalMi * 100) / 100,
      targets: paced.targets,
      repeatCount: null,
      recoveryDurationType: null,
      recoveryDurationValue: null,
    } as T,
  ];
}

/** When flat easy/long and no bookend ask: rename stray Warmup/Cooldown titles to Segment N. */
export function retitleStrandedBookendsAsWork<T extends EasyLongNormalizableSegment>(
  segments: T[],
  workoutType: string,
  sourceText: string
): T[] {
  if (!isEasyOrLongWorkoutType(workoutType)) return segments;
  if (sourceWantsStructuredStandalone(sourceText)) return segments;
  return segments.map((s, i) => {
    if (!isBookendTitle(s.title)) return s;
    return { ...s, title: `Segment ${i + 1}` };
  });
}

export function normalizeEasyLongSegments<T extends EasyLongNormalizableSegment>(
  segments: T[],
  workoutType: string,
  sourceText: string
): T[] {
  if (!isEasyOrLongWorkoutType(workoutType)) return segments;
  if (sourceWantsStructuredStandalone(sourceText)) return segments;

  const work = workSegments(segments);
  let out: T[];
  if (work.length > 1) {
    out = stripInventedBookends(segments, workoutType, sourceText);
  } else if (segments.length > 1) {
    out = mergeEasyLongSingleWorkBlock(segments, workoutType, sourceText);
  } else {
    out = segments;
  }
  out = retitleStrandedBookendsAsWork(out, workoutType, sourceText);
  return out.map((s, i) => ({ ...s, stepOrder: i + 1 }));
}