/**
 * Standalone build-a-run: one work-block stamp, segment rows in UX.
 * Deterministic parse for warmup / progressive / cooldown lines.
 */

import { parsePaceToSecondsPerMile } from "@/lib/workout-generator/pace-calculator";
import type { ParsedPasteSegment, ParsedPasteWorkout } from "@/lib/training/parse-pasted-workout";

const PROGRESSIVE_DROP_SEC_PER_MILE = 10;
const PROGRESSIVE_PACE_BAND_SEC = 2;

function formatPaceSecPerMile(sec: number): string {
  const s = Math.max(1, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

export function parseProgressiveStartPaceToken(token: string): number | null {
  const t = token.trim();
  if (!t) return null;
  if (/^\d{1,2}:\d{2}$/.test(t)) {
    try {
      return parsePaceToSecondsPerMile(t);
    } catch {
      return null;
    }
  }
  const n = parseFloat(t);
  if (!Number.isFinite(n) || n < 4 || n > 16) return null;
  if (t.includes(".")) {
    const whole = Math.floor(n);
    const frac = n - whole;
    if (frac > 0 && frac < 1) {
      const sec = Math.round(frac * 60);
      try {
        return parsePaceToSecondsPerMile(`${whole}:${String(sec).padStart(2, "0")}`);
      } catch {
        return null;
      }
    }
  }
  try {
    return parsePaceToSecondsPerMile(`${Math.floor(n)}:00`);
  } catch {
    return null;
  }
}

function splitStampedClauses(text: string): string[] {
  const flat = text.trim();
  if (!flat) return [];
  if (flat.includes("\n")) {
    return flat
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
  }
  return flat
    .split(/[,;]+/)
    .map((l) => l.trim())
    .filter(Boolean);
}

function parseBookendLine(
  line: string,
  title: "Warmup" | "Cooldown"
): ParsedPasteSegment | null {
  const label =
    title === "Warmup"
      ? /warm[-\s]?ups?|wu\b/i
      : /cool[-\s]?downs?|cd\b/i;
  if (!label.test(line)) return null;

  const before = line.match(
    /^(\d+(?:\.\d+)?)\s*-?\s*(?:mi(?:le)?s?)\s+(?:easy\s+)?(?:warm[-\s]?ups?|cool[-\s]?downs?)\b/i
  );
  const kind = title === "Warmup" ? "warm[-\\s]?ups?" : "cool[-\\s]?downs?";
  const after = line.match(
    new RegExp(
      `(?:${kind})\\s*:?\\s*(?:of\\s+)?(\\d+(?:\\.\\d+)?)\\s*-?\\s*(?:mi(?:le)?s?)\\b`,
      "i"
    )
  );
  const miles = before ? parseFloat(before[1]!) : after ? parseFloat(after[1]!) : NaN;
  if (!Number.isFinite(miles) || miles <= 0) return null;

  return {
    title,
    durationType: "DISTANCE",
    durationValue: miles,
    effortContext: line,
    paceOffsetSecPerMile: /\beasy\b/i.test(line) ? 90 : null,
  };
}

function parseProgressiveLine(line: string): ParsedPasteSegment[] | null {
  const m = line.match(
    /(\d+(?:\.\d+)?)\s*-?\s*(?:mi(?:le)?s?)\s+progressive\s+from\s+(\d{1,2}:\d{2}|\d+(?:\.\d+)?)\b/i
  );
  if (!m) return null;
  const miles = parseFloat(m[1]!);
  if (!Number.isFinite(miles) || miles <= 0 || miles > 40) return null;
  const startSec = parseProgressiveStartPaceToken(m[2]!);
  if (startSec == null) return null;

  const fullMiles = Math.floor(miles);
  const frac = miles - fullMiles;
  const count = frac > 0.001 ? fullMiles + 1 : Math.max(1, fullMiles);
  const segments: ParsedPasteSegment[] = [];

  for (let i = 0; i < count; i++) {
    const isLast = i === count - 1;
    const segMi =
      isLast && frac > 0.001 ? Math.round(frac * 100) / 100 : 1;
    if (!(segMi > 0)) continue;
    const center = startSec - i * PROGRESSIVE_DROP_SEC_PER_MILE;
    const low = formatPaceSecPerMile(center - PROGRESSIVE_PACE_BAND_SEC);
    const high = formatPaceSecPerMile(center + PROGRESSIVE_PACE_BAND_SEC);
    segments.push({
      title: count === 1 ? "Progressive" : `Mile ${i + 1}`,
      durationType: "DISTANCE",
      durationValue: segMi,
      effortContext: `${low}–${high}/mi`,
    });
  }
  return segments.length ? segments : null;
}

function stampedLineRecognized(line: string): boolean {
  return (
    /warm[-\s]?up|cool[-\s]?down|progressive/i.test(line) && /\d/.test(line)
  );
}

/**
 * Line-oriented standalone stamp: one block's worth of segments (WU + progressive miles + CD).
 */
export function tryParseStampedStandaloneLines(sourceText: string): ParsedPasteWorkout | null {
  const clauses = splitStampedClauses(sourceText);
  if (clauses.length === 0) return null;
  if (!clauses.some(stampedLineRecognized)) return null;

  const segments: ParsedPasteSegment[] = [];
  let sawProgressive = false;

  for (const line of clauses) {
    const warmup = parseBookendLine(line, "Warmup");
    if (warmup) {
      segments.push(warmup);
      continue;
    }
    const cooldown = parseBookendLine(line, "Cooldown");
    if (cooldown) {
      segments.push(cooldown);
      continue;
    }
    const progressive = parseProgressiveLine(line);
    if (progressive) {
      segments.push(...progressive);
      sawProgressive = true;
      continue;
    }

    if (stampedLineRecognized(line)) {
      return null;
    }
    if (/\d+(?:\.\d+)?\s*(?:mi|mile|miles)\b/i.test(line)) {
      return null;
    }
  }

  if (segments.length === 0) return null;
  if (!sawProgressive && segments.length < 2) return null;

  const totalMi = Math.round(
    segments.reduce((sum, s) => {
      if (s.durationType !== "DISTANCE") return sum;
      return sum + s.durationValue;
    }, 0) * 10
  ) / 10;

  const suggestedTitle =
    totalMi > 0 ? `Run ${totalMi} miles` : "Structured run";
  const suggestedDescription = sourceText.replace(/\s+/g, " ").trim().slice(0, 160);

  return {
    segments,
    suggestedTitle,
    suggestedDescription,
  };
}