/**
 * Repair AI/coach paste segments when rep count was stored as miles or recovery is orphan.
 */

import type { WorkoutStep } from "@/lib/training/prescription";
import { isRecoveryTitle } from "@/lib/training/segment-summary";

const METERS_TO_MILES = 1 / 1609.34;

function metersToMiles(m: number): number {
  return Math.round(m * METERS_TO_MILES * 10000) / 10000;
}

function parseRepCountFromSource(sourceText: string): number | null {
  const normalized = sourceText.replace(/\s+/g, " ");
  const range = normalized.match(/(\d+)\s*[-–—]\s*(\d+)\s*[x×]/i);
  if (range) {
    const a = parseInt(range[1]!, 10);
    const b = parseInt(range[2]!, 10);
    if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b >= a) {
      return Math.round((a + b) / 2);
    }
  }
  const single = normalized.match(/(?:^|\s)(\d+)\s*[x×]\s*(?:\(|400|800|\d+\s*m\b)/i);
  if (single) {
    const n = parseInt(single[1]!, 10);
    if (Number.isFinite(n) && n > 1 && n <= 50) return n;
  }
  return null;
}

function parseRepMetersFromSource(sourceText: string): number | null {
  const m = sourceText.match(/\b(\d{2,4})\s*m(?:eter)?s?\b/i);
  if (m) {
    const v = parseInt(m[1]!, 10);
    if (Number.isFinite(v) && v >= 100) return v;
  }
  if (/\b400s?\b/i.test(sourceText)) return 400;
  if (/\b800s?\b/i.test(sourceText)) return 800;
  return null;
}

function parseRecoveryMetersFromSource(sourceText: string): number | null {
  const withM = sourceText.match(
    /(?:recovery|rest|active)[^\n.]{0,40}?(\d{2,4})\s*m\b/i
  );
  if (withM) {
    const v = parseInt(withM[1]!, 10);
    if (Number.isFinite(v) && v > 0) return v;
  }
  const plain = sourceText.match(/\+\s*(\d{2,4})\s*m\b/i);
  if (plain) {
    const v = parseInt(plain[1]!, 10);
    if (Number.isFinite(v) && v > 0) return v;
  }
  return null;
}

function looksLikeMisplacedRepCountMiles(seg: WorkoutStep, reps: number): boolean {
  if (seg.durationType !== "DISTANCE") return false;
  if (seg.repeatCount != null && seg.repeatCount > 1) return false;
  const v = seg.durationValue;
  if (!Number.isFinite(v) || v < 2 || v > 30) return false;
  if (Math.abs(v - Math.round(v)) > 0.01) return false;
  if (reps <= 0) return false;
  if (Math.abs(v - reps) > 2 && v !== reps) {
    if (v !== reps) return Math.abs(v - reps) <= 4;
  }
  const title = (seg.title ?? "").toLowerCase().trim();
  if (
    title === "main" ||
    title === "main work" ||
    title === "easy" ||
    title === "warmup" ||
    title === "warm-up" ||
    title === "cooldown" ||
    title === "cool-down" ||
    title === "long" ||
    title === "rest"
  ) {
    return false;
  }
  const intervalish =
    /interval|repeat|400|track|fartlek|rep\b/i.test(title) || title === "intervals";
  return intervalish;
}

function recoveryMilesFromSegment(seg: WorkoutStep): number | null {
  if (seg.durationType !== "DISTANCE") return null;
  const v = seg.durationValue;
  if (!Number.isFinite(v) || v <= 0) return null;
  if (v >= 0.5) return null;
  return v;
}

/**
 * When source text describes track repeats, fix segments that used rep count as miles
 * and merge trailing Recovery rows into inline recovery fields.
 */
export function repairRepeatsFromSourceText(
  segments: WorkoutStep[],
  sourceText: string
): WorkoutStep[] {
  const trimmed = sourceText.trim();
  if (!trimmed || segments.length === 0) return segments;

  const repsFromSource = parseRepCountFromSource(trimmed);
  if (repsFromSource == null || repsFromSource <= 1) {
    return segments;
  }

  const repMeters = parseRepMetersFromSource(trimmed);
  if (repMeters == null) return segments;

  const recMeters = parseRecoveryMetersFromSource(trimmed);
  const repMi = metersToMiles(repMeters);

  let out: WorkoutStep[] = segments.map((s) => ({ ...s }));

  for (let i = 0; i < out.length; i++) {
    const seg = out[i]!;
    const reps = repsFromSource;
    if (reps <= 1) continue;
    if (!looksLikeMisplacedRepCountMiles(seg, reps)) continue;
    if (seg.durationValue >= 1.5 && Math.round(seg.durationValue) === reps && repMi < 1) {
      const next = out[i + 1];
      let recoveryMi: number | null = recMeters != null ? metersToMiles(recMeters) : null;
      if (next && isRecoveryTitle(next.title ?? "") && !next.repeatCount) {
        recoveryMi = recoveryMilesFromSegment(next) ?? recoveryMi;
      }
      out[i] = {
        ...seg,
        durationValue: repMi,
        repeatCount: reps,
        title: seg.title?.trim() || "Intervals",
        ...(recoveryMi != null
          ? { recoveryDurationType: "DISTANCE" as const, recoveryDurationValue: recoveryMi }
          : {}),
      };
      if (next && isRecoveryTitle(next.title ?? "")) {
        out.splice(i + 1, 1);
      }
    }
  }

  if (repMi < 1) {
    out = out.map((seg) => {
      if (isRecoveryTitle(seg.title ?? "")) return seg;
      if (seg.repeatCount != null && seg.repeatCount > 1) {
        if (seg.durationValue > 0.5) {
          return { ...seg, durationValue: repMi };
        }
        let recoveryMi = seg.recoveryDurationValue;
        if (
          (recoveryMi == null || recoveryMi <= 0) &&
          recMeters != null
        ) {
          recoveryMi = metersToMiles(recMeters);
        }
        if (recoveryMi != null && recoveryMi > 0) {
          return {
            ...seg,
            recoveryDurationType: seg.recoveryDurationType ?? "DISTANCE",
            recoveryDurationValue: recoveryMi,
          };
        }
      }
      return seg;
    });
  }

  const orphanIdx = out.findIndex(
    (s, i) =>
      isRecoveryTitle(s.title ?? "") &&
      i > 0 &&
      (out[i - 1]!.repeatCount ?? 0) <= 1 &&
      !isRecoveryTitle(out[i - 1]!.title ?? "")
  );
  if (orphanIdx > 0) {
    const work = out[orphanIdx - 1]!;
    const rec = out[orphanIdx]!;
    const recMi = recoveryMilesFromSegment(rec);
    if (recMi != null && work.durationType === "DISTANCE") {
      out[orphanIdx - 1] = {
        ...work,
        durationValue: work.durationValue > 0.5 ? repMi : work.durationValue,
        repeatCount: repsFromSource,
        recoveryDurationType: "DISTANCE",
        recoveryDurationValue: recMi,
      };
      out.splice(orphanIdx, 1);
    }
  }

  return out;
}