/**
 * Deterministic parse for coach prose pastes (before OpenAI fallback).
 * Handles N×minutes and N×distance reps with effort labels (tempo, 5K, etc.).
 */

import type { WorkoutStep } from "@/lib/training/prescription";
import {
  parsePaceToSecondsPerMile,
  paceTargetFromSecondsPerMile,
  secondsPerMileToSecondsPerKm,
} from "@/lib/workout-generator/pace-calculator";
import { tryParseStampedStandaloneLines } from "@/lib/training/standalone-stamped-workout-parse";

const METERS_TO_MILES = 1 / 1609.34;

export type ParsedPasteSegment = {
  title: string;
  durationType: "DISTANCE" | "TIME";
  durationValue: number;
  repeatCount?: number;
  /** Multi-step cycle inside one repeat (e.g. 1′ @ 10K / 1′ steady). */
  cycleSteps?: ParsedPasteSegment[];
  /** Sec/mi vs athlete 5K anchor; omit targets when null or no anchor on materialize. */
  paceOffsetSecPerMile?: number | null;
  recoveryDurationType?: "DISTANCE" | "TIME" | null;
  recoveryDurationValue?: number | null;
  /** Sec/mi vs 5K for between-rep / alternating slow leg when set. */
  recoveryPaceOffsetSecPerMile?: number | null;
  /** Local clause after the rep match — used for pace/recovery parsing at materialize. */
  effortContext?: string;
  /** Untimed between-rep note. No duration is invented. */
  betweenRepNote?: string;
};

export type ParsedPasteWorkout = {
  segments: ParsedPasteSegment[];
  suggestedTitle: string;
  suggestedDescription: string;
};

type ScanMatch = {
  index: number;
  durationType: "DISTANCE" | "TIME";
  repeatCount: number;
  durationValue: number;
  /** Text immediately after the rep prescription (excludes later blocks). */
  effortContext: string;
};

/** Effort labels for this rep only — stop before the next prescription clause. */
function localEffortContext(text: string, matchIndex: number, matchLength: number): string {
  const after = text.slice(matchIndex + matchLength, matchIndex + matchLength + 140);
  const stop = after.search(/\bfollowed by\b|\bthen\b|\band then\b|;\s*|\(\s*\d+\s*[x×]/i);
  const tail = stop >= 0 ? after.slice(0, stop) : after;
  return `${text.slice(matchIndex, matchIndex + matchLength)} ${tail}`.trim();
}

export type ParsedBetweenRepRecovery = {
  recoveryDurationType: "DISTANCE" | "TIME";
  recoveryDurationValue: number;
};

/** Parse "with 400m jog", "400m easy recovery between repeats", etc. */
export function parseBetweenRepRecoveryFromText(text: string): ParsedBetweenRepRecovery | null {
  const normalized = text.trim().replace(/\s+/g, " ");
  if (!normalized) return null;

  const withPattern =
    /(?:w\/|with)\s*(\d+(?:\.\d+)?)\s*(sec(?:ond)?s?|s\b|m\b|meter|meters|mi\b|mile|miles|km\b|min(?:ute)?s?)?\s*(?:easy\s*)?(?:jog\s*)?(?:recovery|rest)?(?:\s*between|\s*between\s*repeat)?/i;
  let m = normalized.match(withPattern);

  if (!m) {
    m = normalized.match(
      /(\d+(?:\.\d+)?)\s*(m\b|meter|meters|mi\b|mile|miles|km\b)\s*(?:easy\s*)?(?:jog\s*)?(?:recovery|rest)\s*(?:between|\bbetween\s*repeat)?/i
    );
  }

  if (!m) {
    m = normalized.match(
      /jog\s*([\d,]+(?:\.\d+)?)\s*(m\b|meter|meters|mi\b|mile|miles|km\b)\s*(?:for\s*)?(?:recovery|rest)/i
    );
    if (m) {
      const raw = parseFloat(m[1].replace(/,/g, ""));
      const unit = (m[2] || "m").toLowerCase();
      if (Number.isFinite(raw) && raw > 0) {
        if (unit === "mi" || unit === "mile" || unit === "miles") {
          return { recoveryDurationType: "DISTANCE", recoveryDurationValue: raw };
        }
        if (unit === "km") {
          return {
            recoveryDurationType: "DISTANCE",
            recoveryDurationValue: Math.round((raw / 1.60934) * 1000) / 1000,
          };
        }
        return {
          recoveryDurationType: "DISTANCE",
          recoveryDurationValue: metersToMiles(raw),
        };
      }
    }
  }

  if (!m) {
    m = normalized.match(
      /\/\s*(\d+(?:\.\d+)?)\s*-?\s*(mi\b|mile|miles|km\b|m\b|meter|meters|min(?:ute)?s?)\b/i
    );
  }

  if (!m) {
    const plainSec = normalized.match(
      /(\d+(?:\.\d+)?)\s*seconds?\s*(?:of\s*)?(?:rest|recovery)\b/i
    );
    if (plainSec) {
      const sec = parseFloat(plainSec[1]);
      if (Number.isFinite(sec) && sec > 0) {
        return {
          recoveryDurationType: "TIME",
          recoveryDurationValue: Math.round((sec / 60) * 100) / 100,
        };
      }
    }
  }

  if (!m) {
    const secWith = normalized.match(
      /(?:w\/|with)\s*(\d+(?:\.\d+)?)\s*second(?:s)?\s*(?:of\s*)?(?:rest|recovery)?/i
    );
    if (secWith) {
      const sec = parseFloat(secWith[1]);
      if (Number.isFinite(sec) && sec > 0) {
        return { recoveryDurationType: "TIME", recoveryDurationValue: Math.round((sec / 60) * 100) / 100 };
      }
    }
  }

  if (!m) {
    const clockRest = normalized.match(
      /(\d{1,2}):(\d{2})\s*(?:second(?:s)?\s*)?(?:rest|recovery)/i
    );
    if (clockRest) {
      const minutes = parseInt(clockRest[1], 10);
      const seconds = parseInt(clockRest[2], 10);
      if (Number.isFinite(minutes) && Number.isFinite(seconds)) {
        const totalMin = minutes + seconds / 60;
        if (totalMin > 0) {
          return { recoveryDurationType: "TIME", recoveryDurationValue: Math.round(totalMin * 100) / 100 };
        }
      }
    }
  }

  if (!m) return null;

  const raw = parseFloat(m[1]);
  const unitRaw = (m[2] || "").toLowerCase();
  const unit =
    unitRaw ||
    (/\bsecond/.test(m[0]) ? "sec" : /\bmin/.test(m[0]) ? "min" : "m");
  if (!Number.isFinite(raw) || raw <= 0) return null;

  if (unit.startsWith("sec") || unit === "s") {
    return {
      recoveryDurationType: "TIME",
      recoveryDurationValue: Math.round((raw / 60) * 100) / 100,
    };
  }
  if (unit.startsWith("min")) {
    return { recoveryDurationType: "TIME", recoveryDurationValue: raw };
  }
  if (unit === "mi" || unit === "mile" || unit === "miles") {
    return { recoveryDurationType: "DISTANCE", recoveryDurationValue: raw };
  }
  if (unit === "km") {
    return {
      recoveryDurationType: "DISTANCE",
      recoveryDurationValue: Math.round((raw / 1.60934) * 1000) / 1000,
    };
  }
  return {
    recoveryDurationType: "DISTANCE",
    recoveryDurationValue: metersToMiles(raw),
  };
}

function parseExplicitPaceBandSecPerMile(context: string): { low: number; high: number } | null {
  const m = context.match(
    /(\d{1,2}:\d{2})\s*[–\-—]\s*(\d{1,2}:\d{2})\s*(?:\/\s*)?(?:mi(?:le)?s?|minutes?\s+per\s+mile)?/i
  );
  if (!m) return null;
  try {
    const a = parsePaceToSecondsPerMile(m[1].trim());
    const b = parsePaceToSecondsPerMile(m[2].trim());
    return { low: Math.min(a, b), high: Math.max(a, b) };
  } catch {
    return null;
  }
}

/** Single clock pace e.g. "at 6:15 minutes per mile". */
function parseExplicitSinglePaceSecPerMile(context: string): number | null {
  const m =
    context.match(
      /(?:at|@)\s*(\d{1,2}:\d{2})\s*(?:minutes?\s+per\s+mile|\/\s*mi\b|per\s+mile)?/i
    ) ?? context.match(/(\d{1,2}:\d{2})\s*minutes?\s+per\s+mile/i);
  if (!m) return null;
  try {
    return parsePaceToSecondsPerMile(m[1].trim());
  } catch {
    return null;
  }
}

function parseExplicitPaceSecPerMile(context: string): { low: number; high: number } | null {
  const band = parseExplicitPaceBandSecPerMile(context);
  if (band) return band;
  const single = parseExplicitSinglePaceSecPerMile(context);
  if (single == null) return null;
  return { low: single, high: single };
}

/** Public helper for shape / materialize paths. */
export function explicitPaceSecPerMileFromContext(context: string): { low: number; high: number } | null {
  return parseExplicitPaceSecPerMile(context);
}

export function effortTextToPaceOffsetSecPerMile(text: string): number | null {
  const t = text.toLowerCase();
  if (/\b5\s*k\s*(?:race\s*)?pace\b|\b5k\s*(?:race\s*)?pace\b|\b5\s*k\b|\b5k\b/.test(t)) return 0;
  if (/\b10\s*k\b|\b10k\b/.test(t)) return 15;
  if (/\btempo\b|\bthreshold\b/.test(t)) return 15;
  if (/\bmarathon\b|\bmp\b/.test(t)) return 45;
  if (/\binterval\b|\bspeed\b/.test(t)) return -10;
  if (/\bsteady\b|\beasy\b/.test(t)) return 90;
  return null;
}

function metersToMiles(meters: number): number {
  return Math.round(meters * METERS_TO_MILES * 1000) / 1000;
}

/** Rep distance when unit is omitted (e.g. "4 x 2000" → meters; "6 x 2 mile" → miles). */
export function inferRepDistanceMiles(amount: number, unitRaw: string | undefined, effortContext: string): number | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const unit = unitRaw?.toLowerCase();
  if (unit === "k") {
    return Math.round((amount / 1.60934) * 1000) / 1000;
  }
  if (unit === "km") {
    return Math.round((amount / 1.60934) * 1000) / 1000;
  }
  if (unit === "mi" || unit === "mile" || unit === "miles") {
    return amount;
  }
  if (unit === "m" || unit === "meter" || unit === "meters") {
    return metersToMiles(amount);
  }
  const ctx = effortContext.toLowerCase();
  if (/\b(?:mi|mile|miles)\b/.test(ctx)) {
    return amount;
  }
  if (/\b(?:meter|meters|metres)\b/.test(ctx)) {
    return metersToMiles(amount);
  }
  if (amount >= 200) {
    return metersToMiles(amount);
  }
  return amount;
}

/** Parse one timed leg: `3 minutes ON at 7:25/mile`, `1' @ 10K`, etc. */
function parseTimedCycleLeg(leg: string): ParsedPasteSegment | null {
  const trimmed = leg.trim();
  const onOffRe =
    /(\d+(?:\.\d+)?)\s*(?:'|’|"|″|"|min(?:ute)?s?)\s*(?:(ON|OFF)\s+)?(?:@|at)?\s*([^\s/,]+(?:\s+[^\s/,]+)*|\d{1,2}:\d{2}(?:\s*\/\s*(?:mi(?:le)?s?)?)?)/i;
  const lm = trimmed.match(onOffRe);
  if (!lm) return null;
  const amount = parseFloat(lm[1]);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const onOff = (lm[2] ?? "").toUpperCase();
  const effort = (lm[3] ?? "").trim();
  const fullContext = trimmed;
  const minutes = /'|”|″|"/.test(trimmed) && !/\bmin/i.test(trimmed) ? amount : amount;
  const explicit = parseExplicitPaceSecPerMile(fullContext);
  const offset = explicit ? null : effortTextToPaceOffsetSecPerMile(effort);
  const title =
    onOff === "OFF"
      ? "Recovery"
      : onOff === "ON"
        ? "Work"
        : titleForSegment("TIME", effort, offset);
  return {
    title,
    durationType: "TIME",
    durationValue: minutes,
    paceOffsetSecPerMile: offset,
    effortContext: fullContext,
  };
}

/** Coach note with labeled sections (warm-up, main set ON/OFF bullets). */
function tryParseCoachStructuredNote(text: string): ParsedPasteWorkout | null {
  const hasStructure =
    /\*\*Main Set\*\*|Main Set:/i.test(text) &&
    (/\bON\s+at\s+\d{1,2}:\d{2}/i.test(text) || /\bOFF\s+at\s+\d{1,2}:\d{2}/i.test(text));
  if (!hasStructure) return null;

  const nameMatch =
    text.match(/\*\*Workout Name:\*\*\s*(.+)/i) ?? text.match(/Workout Name:\s*(.+)/i);
  const suggestedTitle = nameMatch?.[1]?.trim().replace(/\*\*/g, "") ?? "Workout";

  const repMatch = text.match(/(\d+)\s+repetitions?\s+of/i);
  const parenMatch = text.match(/(\d+)\s*[x×]\s*\(/i);
  const repeatCount = repMatch
    ? parseInt(repMatch[1], 10)
    : parenMatch
      ? parseInt(parenMatch[1], 10)
      : null;
  if (repeatCount == null || !Number.isFinite(repeatCount) || repeatCount < 1) return null;

  const onLine = text.match(
    /(\d+(?:\.\d+)?)\s*min(?:ute)?s?\s+ON\s+at\s+(\d{1,2}:\d{2})\s*(?:\/\s*mile)?/i
  );
  const offLine = text.match(
    /(\d+(?:\.\d+)?)\s*min(?:ute)?s?\s+OFF\s+at\s+(\d{1,2}:\d{2})\s*(?:\/\s*mile)?/i
  );
  if (!onLine || !offLine) return null;

  const onMin = parseFloat(onLine[1]);
  const offMin = parseFloat(offLine[1]);
  if (!Number.isFinite(onMin) || !Number.isFinite(offMin) || onMin <= 0 || offMin <= 0) return null;

  const bookends = scanBookendSegments(text).map((b) => b.segment);
  const cooldownRaw = text.match(/\*\*Cool-?Down\*\*:?\s*([^\n]+)/i)?.[1] ?? "";
  if (cooldownRaw && !bookends.some((b) => b.title === "Cooldown")) {
    const rangeM = cooldownRaw.match(/(\d+(?:\.\d+)?)\s*[–\-—]\s*(\d+(?:\.\d+)?)\s*(?:mi|mile)/i);
    const singleM = cooldownRaw.match(/(\d+(?:\.\d+)?)\s*(?:mi|mile)/i);
    let mi: number | null = null;
    if (rangeM) {
      mi = (parseFloat(rangeM[1]) + parseFloat(rangeM[2])) / 2;
    } else if (singleM) {
      mi = parseFloat(singleM[1]);
    }
    if (mi != null && Number.isFinite(mi) && mi > 0) {
      bookends.push({
        title: "Cooldown",
        durationType: "DISTANCE",
        durationValue: Math.round(mi * 10) / 10,
        paceOffsetSecPerMile: 90,
        effortContext: cooldownRaw,
      });
    }
  }

  const cycleSteps: ParsedPasteSegment[] = [
    {
      title: "Work",
      durationType: "TIME",
      durationValue: onMin,
      paceOffsetSecPerMile: null,
      effortContext: `ON at ${onLine[2]}/mile`,
    },
    {
      title: "Recovery",
      durationType: "TIME",
      durationValue: offMin,
      paceOffsetSecPerMile: null,
      effortContext: `OFF at ${offLine[2]}/mile`,
    },
  ];

  const segments: ParsedPasteSegment[] = [...bookends];
  segments.push({
    title: /\bfartlek\b/i.test(text) ? "Fartlek" : "Intervals",
    durationType: "TIME",
    durationValue: onMin,
    repeatCount,
    cycleSteps,
    paceOffsetSecPerMile: null,
    effortContext: `${repeatCount}× ON/OFF`,
  });

  const summary = text.replace(/\s+/g, " ").slice(0, 160);
  return { segments, suggestedTitle, suggestedDescription: summary };
}

/**
 * Split `2 min @ 6:55/mi + 1 min easy` on + or comma, and `1' @ 10K / 1' steady` on a
 * spaced slash. Do not split the `/` in `6:55/mi`.
 */
function splitCycleInnerLegs(inner: string): string[] {
  return inner
    .split(/\s*(?:,|\+|(?<=\s)\/(?=\s))\s*/)
    .map((leg) => leg.trim())
    .filter(Boolean);
}

/** First line when it names the session, e.g. `Tuesday — CIM Race Week Tune-up`. */
function leadingWorkoutTitle(text: string): string | null {
  const first = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  if (!first) return null;
  const line = first.replace(/^[-*•]\s*/, "").replace(/\*\*/g, "").trim();
  if (!line || line.length > 90) return null;
  if (/^\d/.test(line)) return null;
  if (/\d+\s*[x×]/i.test(line)) return null;
  if (/\b(?:warm[\s-]?ups?|cool[\s-]?downs?)\b/i.test(line)) return null;
  return line;
}

/** `400m @ 10K pace` or `100m active recovery` inside a parenthesized block. */
function parseDistanceCycleLeg(leg: string): ParsedPasteSegment | null {
  const trimmed = leg.trim();
  const distM = trimmed.match(/^(\d+(?:\.\d+)?)\s*(m\b|meter|meters|mi\b|mile|miles|km\b)/i);
  if (!distM) return null;
  const amount = parseFloat(distM[1]!);
  const miles = distanceTokenToMiles(amount, distM[2]!);
  if (miles == null) return null;
  const offset = effortTextToPaceOffsetSecPerMile(trimmed);
  const isRest = /\brecovery\b|\bactive\b|\beasy\b|\bjog\b|\bfloat\b/i.test(trimmed);
  const title = isRest ? "Recovery" : titleForSegment("DISTANCE", trimmed, offset);
  return {
    title,
    durationType: "DISTANCE",
    durationValue: miles,
    paceOffsetSecPerMile: isRest ? 90 : offset,
    effortContext: trimmed,
  };
}

function repeatCountFromCountToken(countPart: string): number | null {
  const trimmed = countPart.trim();
  const range = trimmed.match(/(\d+)\s*[-–—]\s*(\d+)/);
  if (range) {
    const a = parseInt(range[1]!, 10);
    const b = parseInt(range[2]!, 10);
    if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b >= a) {
      return Math.round((a + b) / 2);
    }
  }
  const n = parseInt(trimmed, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * `10–14 x (400m @ 10K pace + 100m active recovery)` — distance legs in parens, not time.
 */
function tryParseDistanceCycleRepeatBlock(text: string): ParsedPasteWorkout | null {
  const re =
    /(?:^|[\n\r]|[•\-]\s*)(\d+(?:\s*[-–—]\s*\d+)?)\s*[x×]\s*\(\s*([^)]+)\)/gi;
  let chosen: { index: number; repeatCount: number; inner: string } | null = null;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const inner = m[2] ?? "";
    if (!/\d+\s*m\b/i.test(inner)) continue;
    const repeatCount = repeatCountFromCountToken(m[1] ?? "");
    if (repeatCount == null) continue;
    const legs = splitCycleInnerLegs(inner);
    if (legs.length < 2) continue;
    if (!legs.every((leg) => parseDistanceCycleLeg(leg))) continue;
    chosen = { index: m.index, repeatCount, inner };
    break;
  }
  if (!chosen) return null;

  const cycleSteps: ParsedPasteSegment[] = [];
  for (const leg of splitCycleInnerLegs(chosen.inner)) {
    const parsed = parseDistanceCycleLeg(leg);
    if (!parsed) return null;
    cycleSteps.push(parsed);
  }

  const workSegment: ParsedPasteSegment = {
    title: "Intervals",
    durationType: "DISTANCE",
    durationValue: cycleSteps[0]!.durationValue,
    repeatCount: chosen.repeatCount,
    cycleSteps,
    paceOffsetSecPerMile: cycleSteps[0]!.paceOffsetSecPerMile,
    effortContext: chosen.inner,
  };

  const segments = [
    ...scanBookendSegments(text).map((b) => ({ index: b.index, segment: b.segment })),
    { index: chosen.index, segment: workSegment },
  ]
    .sort((a, b) => a.index - b.index)
    .map((piece) => piece.segment);

  const heading = leadingWorkoutTitle(text);
  const title = heading ?? "Track intervals";
  const summary = text.replace(/\s+/g, " ").slice(0, 160);
  return { segments, suggestedTitle: title, suggestedDescription: summary };
}

/** `400s (10-14 at 10k pace) with 100m active` */
function tryParseDistanceShorthandRepeat(text: string): ParsedPasteWorkout | null {
  const head = text.match(
    /\b(200|300|400|600|800|1000|1200|1600)s\b(?:\s*\(([^)]+)\))?/i
  );
  if (!head) return null;
  const meters = parseInt(head[1]!, 10);
  const miles = metersToMiles(meters);
  const paren = head[2] ?? "";
  const effortCtx = paren || text;
  let repeatCount = 1;
  const inParen = paren.match(/(\d+)\s*[-–—]\s*(\d+)/);
  const inText = text.match(/(\d+)\s*[-–—]\s*(\d+)\s+at/i);
  const range = inParen ?? inText;
  if (range) {
    repeatCount = Math.round((parseInt(range[1]!, 10) + parseInt(range[2]!, 10)) / 2);
  } else {
    const single = text.match(/(?:^|\s)(\d+)\s*[x×]\s*/i);
    if (single) repeatCount = parseInt(single[1]!, 10);
  }
  if (!Number.isFinite(repeatCount) || repeatCount < 1) repeatCount = 8;

  const offset = effortTextToPaceOffsetSecPerMile(effortCtx);
  const recovery = parseBetweenRepRecoveryFromText(text);
  const bookends = scanBookendSegments(text).map((b) => b.segment);

  const main: ParsedPasteSegment = {
    title: "Intervals",
    durationType: "DISTANCE",
    durationValue: miles,
    repeatCount: repeatCount > 1 ? repeatCount : undefined,
    paceOffsetSecPerMile: offset,
    recoveryDurationType: recovery?.recoveryDurationType ?? null,
    recoveryDurationValue: recovery?.recoveryDurationValue ?? null,
    effortContext: head[0],
  };

  const segments = [...bookends, main];
  return {
    segments,
    suggestedTitle: "Track intervals",
    suggestedDescription: text.replace(/\s+/g, " ").slice(0, 160),
  };
}

/** `20 × (1' @ 10K / 1' steady)` or `8x (3 min ON at 7:25, 3 min OFF at 8:25)` */
function tryParseTimeCycleRepeatBlock(text: string): ParsedPasteWorkout | null {
  const m = text.match(/(\d+)\s*[x×]\s*\(\s*([^)]+)\)/i);
  if (!m) return null;
  const repeatCount = parseInt(m[1], 10);
  const inner = m[2] ?? "";
  if (!Number.isFinite(repeatCount) || repeatCount < 1) return null;

  const legs = splitCycleInnerLegs(inner);
  if (legs.length < 2) return null;

  const cycleSteps: ParsedPasteSegment[] = [];

  for (const leg of legs) {
    const parsed = parseTimedCycleLeg(leg);
    if (!parsed) return null;
    cycleSteps.push(parsed);
  }

  const workSegment: ParsedPasteSegment = {
    title: "Intervals",
    durationType: "TIME",
    durationValue: cycleSteps[0]!.durationValue,
    repeatCount,
    cycleSteps,
    paceOffsetSecPerMile: cycleSteps[0]!.paceOffsetSecPerMile,
    effortContext: inner,
  };
  const segments = [
    ...scanBookendSegments(text).map((b) => ({ index: b.index, segment: b.segment })),
    { index: m.index ?? 0, segment: workSegment },
  ]
    .sort((a, b) => a.index - b.index)
    .map((piece) => piece.segment);

  const heading = leadingWorkoutTitle(text);
  const title =
    heading ?? (/\bfartlek\b/i.test(text) ? "Fartlek" : "Track intervals");
  const summary = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && line.replace(/\*\*/g, "").trim() !== heading)
    .join(" ")
    .slice(0, 160);

  return { segments, suggestedTitle: title, suggestedDescription: summary };
}

function titleForSegment(
  durationType: "DISTANCE" | "TIME",
  context: string,
  offset: number | null
): string {
  const t = context.toLowerCase();
  if (/\beasy\b|\brecovery\b|\bjog\b/.test(t)) return "Easy";
  if (/\bsteady\b/.test(t)) return "Steady";
  if (/\btempo\b|\bthreshold\b/.test(t)) return "Tempo";
  if (/\b5\s*k\b|\b5k\b|\b10\s*k\b|\b10k\b/.test(t)) return "Intervals";
  if (offset === -10 || /\binterval\b|\bspeed\b/.test(t)) return "Intervals";
  if (/\d{1,2}:\d{2}/.test(t)) return "Work";
  if (durationType === "TIME") return "Tempo";
  return "Work";
}

function scanPrescriptionMatches(text: string): ScanMatch[] {
  const matches: ScanMatch[] = [];

  const timeRe =
    /(\d+)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:minutes|minute|mins|min|'|”|″)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = timeRe.exec(text)) !== null) {
    const repeatCount = parseInt(m[1], 10);
    const minutes = parseFloat(m[2]);
    if (!Number.isFinite(repeatCount) || repeatCount < 1 || !Number.isFinite(minutes) || minutes <= 0) {
      continue;
    }
    matches.push({
      index: m.index,
      durationType: "TIME",
      repeatCount,
      durationValue: minutes,
      effortContext: localEffortContext(text, m.index, m[0].length),
    });
  }

  const rangeDistRe =
    /(\d+)\s*[-–—]\s*(\d+)\s*[x×]\s*(\d+(?:\.\d+)?)\s*-?\s*(k\b|m\b|meter|meters|mi\b|mile|miles|km\b)?(?!\s*-?\s*(?:min(?:ute)?s?)\b)/gi;
  while ((m = rangeDistRe.exec(text)) !== null) {
    const a = parseInt(m[1], 10);
    const b = parseInt(m[2], 10);
    const repeatCount = Math.round((a + b) / 2);
    const amount = parseFloat(m[3]!);
    const unitRaw = m[4];
    if (!Number.isFinite(repeatCount) || repeatCount < 1 || !Number.isFinite(amount) || amount <= 0) {
      continue;
    }
    const effortContext = localEffortContext(text, m.index, m[0].length);
    const miles = inferRepDistanceMiles(amount, unitRaw, effortContext);
    if (miles == null) continue;
    matches.push({
      index: m.index,
      durationType: "DISTANCE",
      repeatCount,
      durationValue: miles,
      effortContext,
    });
  }

  const distRe =
    /(\d+)\s*[x×]\s*(\d+(?:\.\d+)?)\s*-?\s*(k\b|m\b|meter|meters|mi\b|mile|miles|km\b)?(?!\s*-?\s*(?:min(?:ute)?s?)\b)/gi;
  while ((m = distRe.exec(text)) !== null) {
    if (matches.some((hit) => Math.abs(hit.index - m!.index) < 4)) continue;
    const repeatCount = parseInt(m[1], 10);
    const amount = parseFloat(m[2]);
    const unitRaw = m[3];
    if (!Number.isFinite(repeatCount) || repeatCount < 1 || !Number.isFinite(amount) || amount <= 0) {
      continue;
    }
    const effortContext = localEffortContext(text, m.index, m[0].length);
    const miles = inferRepDistanceMiles(amount, unitRaw, effortContext);
    if (miles == null) continue;
    if (matches.some((hit) => hit.index === m!.index)) continue;
    matches.push({
      index: m.index,
      durationType: "DISTANCE",
      repeatCount,
      durationValue: miles,
      effortContext,
    });
  }

  matches.sort((a, b) => a.index - b.index);
  return matches;
}

function parseCommaNumber(raw: string): number | null {
  const n = parseFloat(raw.replace(/,/g, "").trim());
  return Number.isFinite(n) && n > 0 ? n : null;
}

function distanceTokenToMiles(amount: number, unitRaw: string): number | null {
  const unit = unitRaw.toLowerCase();
  if (unit === "mi" || unit === "mile" || unit === "miles") return amount;
  if (unit === "km") return Math.round((amount / 1.60934) * 1000) / 1000;
  if (unit === "m" || unit === "meter" || unit === "meters") return metersToMiles(amount);
  return null;
}

/** Bookends + "8 miles alternating marathon pace and slightly slower" (1 mi / 1 mi pairs). */
function tryParseAlternatingMarathonBlock(text: string): ParsedPasteWorkout | null {
  const normalized = text.trim().replace(/\s+/g, " ");
  if (!/\balternating\b/i.test(normalized)) return null;
  if (!/\b(?:marathon\s*pace|\bmp\b)/i.test(normalized)) return null;

  const workM =
    normalized.match(
      /(\d+(?:\.\d+)?)\s*(?:mi|mile|miles)\b[^,.]*\balternating/i
    ) ??
    normalized.match(
      /(\d+(?:\.\d+)?)\s*(?:mi|mile|miles)\b[^,.]*(?:marathon\s*pace|\bmp\b)/i
    );
  if (!workM) return null;
  const workMi = parseFloat(workM[1]);
  if (!Number.isFinite(workMi) || workMi <= 0) return null;

  const bookends = scanBookendSegments(normalized).map((b) => b.segment);
  const warmup = bookends.find((s) => s.title === "Warmup");
  const cooldown = bookends.find((s) => s.title === "Cooldown");

  const pairMi = 2;
  const repeatCount = Math.max(1, Math.round(workMi / pairMi));

  const segments: ParsedPasteSegment[] = [];
  if (warmup) segments.push(warmup);
  segments.push({
    title: "Marathon pace",
    durationType: "DISTANCE",
    durationValue: 1,
    repeatCount,
    paceOffsetSecPerMile: 45,
    recoveryDurationType: "DISTANCE",
    recoveryDurationValue: 1,
    recoveryPaceOffsetSecPerMile: 60,
    effortContext: "1 mile marathon pace, 1 mile slightly slower",
  });
  if (cooldown) segments.push(cooldown);

  const warmupMi = warmup?.durationType === "DISTANCE" ? warmup.durationValue : 0;
  const cooldownMi = cooldown?.durationType === "DISTANCE" ? cooldown.durationValue : 0;
  const totalMi = Math.round((warmupMi + workMi + cooldownMi) * 10) / 10;
  const summary = normalized.slice(0, 160);

  return {
    segments,
    suggestedTitle: `alternating MP - ${totalMi} miles`,
    suggestedDescription: summary,
  };
}

/** Coach block lists: "Block 1: Repeat 3 times:" with Run / Jog bullets. */
function tryParseCoachBlockWorkout(text: string): ParsedPasteWorkout | null {
  if (!/repeat\s+\d+\s+times/i.test(text)) return null;

  const blockRe =
    /Block\s+(\d+):\s*Repeat\s+(\d+)\s+times:?\s*([\s\S]*?)(?=Block\s+\d+\s*:|Cooldown:|$)/gi;
  const segments: ParsedPasteSegment[] = [];
  let m: RegExpExecArray | null;

  while ((m = blockRe.exec(text)) !== null) {
    const blockNum = m[1];
    const repeatCount = parseInt(m[2], 10);
    const body = m[3] ?? "";
    if (!Number.isFinite(repeatCount) || repeatCount < 1) continue;

    const runLine = body.match(/Run\s+([\d,][^\n]*)/i)?.[1];
    if (!runLine) continue;

    const distMatch = runLine.match(
      /([\d,]+(?:\.\d+)?)\s*(meters|meter|m\b|mi\b|mile|miles|km\b)/i
    );
    if (!distMatch) continue;
    const amount = parseCommaNumber(distMatch[1]);
    if (amount == null) continue;
    const miles = distanceTokenToMiles(amount, distMatch[2]);
    if (miles == null) continue;

    const effortContext = runLine.trim();
    const offset = effortTextToPaceOffsetSecPerMile(effortContext);
    const recovery =
      repeatCount > 1 ? parseBetweenRepRecoveryFromText(body) : null;

    segments.push({
      title: `Block ${blockNum}`,
      durationType: "DISTANCE",
      durationValue: miles,
      repeatCount: repeatCount > 1 ? repeatCount : undefined,
      paceOffsetSecPerMile: offset,
      recoveryDurationType: recovery?.recoveryDurationType ?? null,
      recoveryDurationValue: recovery?.recoveryDurationValue ?? null,
      effortContext,
    });
  }

  if (segments.length === 0) return null;

  const summary = text.replace(/\s+/g, " ").slice(0, 160);
  return {
    segments,
    suggestedTitle: segments.length > 1 ? "Track workout — blocks" : "Track workout",
    suggestedDescription: summary,
  };
}

function bookendDuration(
  amount: number,
  unitRaw: string
): { durationType: "DISTANCE" | "TIME"; durationValue: number } | null {
  const unit = unitRaw.toLowerCase();
  if (unit.startsWith("min")) {
    return { durationType: "TIME", durationValue: amount };
  }
  const miles = distanceTokenToMiles(amount, unitRaw);
  if (miles == null) return null;
  return { durationType: "DISTANCE", durationValue: miles };
}

const BOOKEND_UNIT =
  "minutes|minute|mins|min|miles|mile|mi|kilometers|km|meters|meter|m";
const RANGE_DASH = "[-\\u2013\\u2014]";

function durationFromAmount(
  amountA: string,
  amountB: string | undefined,
  unitRaw: string
): { durationType: "DISTANCE" | "TIME"; durationValue: number } | null {
  const a = parseFloat(amountA);
  if (!Number.isFinite(a) || a <= 0 || !unitRaw) return null;
  const b = amountB != null && amountB !== "" ? parseFloat(amountB) : NaN;
  const amount =
    Number.isFinite(b) && b > 0 ? Math.round(((a + b) / 2) * 10) / 10 : a;
  return bookendDuration(amount, unitRaw);
}

/** "3 mile warm up", "warmup of 2 miles", and "Warmup: 2–3 miles easy". */
function scanBookendSegments(
  text: string
): Array<{ index: number; segment: ParsedPasteSegment }> {
  const specs: Array<{ title: "Warmup" | "Cooldown"; label: string }> = [
    { title: "Warmup", label: "warm[\\s-]?ups?|wu\\b" },
    { title: "Cooldown", label: "cool[\\s-]?downs?|cd\\b" },
  ];
  const out: Array<{ index: number; segment: ParsedPasteSegment }> = [];

  const push = (
    title: "Warmup" | "Cooldown",
    index: number,
    amountA: string,
    amountB: string | undefined,
    unitRaw: string,
    effortContext: string
  ) => {
    if (
      out.some(
        (existing) => existing.segment.title === title && Math.abs(existing.index - index) < 24
      )
    ) {
      return;
    }
    const dur = durationFromAmount(amountA, amountB, unitRaw);
    if (!dur) return;
    out.push({
      index,
      segment: {
        title,
        durationType: dur.durationType,
        durationValue: dur.durationValue,
        paceOffsetSecPerMile: null,
        effortContext,
      },
    });
  };

  for (const spec of specs) {
    const beforeLabel = new RegExp(
      `(\\d+(?:\\.\\d+)?)(?:\\s*${RANGE_DASH}\\s*(\\d+(?:\\.\\d+)?))?\\s*-?\\s*(${BOOKEND_UNIT})\\s+(?:easy\\s+)?(?:${spec.label})`,
      "gi"
    );
    const afterLabel = new RegExp(
      `(?:${spec.label})(?:\\*\\*)?\\s*:?\\s+(?:of\\s+|for\\s+)?(\\d+(?:\\.\\d+)?)(?:\\s*${RANGE_DASH}\\s*(\\d+(?:\\.\\d+)?))?\\s*-?\\s*(${BOOKEND_UNIT})`,
      "gi"
    );
    let m: RegExpExecArray | null;
    while ((m = beforeLabel.exec(text)) !== null) {
      push(spec.title, m.index, m[1], m[2], m[3], m[0]);
    }
    while ((m = afterLabel.exec(text)) !== null) {
      push(spec.title, m.index, m[1], m[2], m[3], m[0]);
    }
  }

  return out;
}

function parseSectionBookend(
  body: string,
  title: "Warmup" | "Cooldown"
): ParsedPasteSegment | null {
  const range = body.match(
    new RegExp(
      `(\\d+(?:\\.\\d+)?)\\s*${RANGE_DASH}\\s*(\\d+(?:\\.\\d+)?)\\s*(?:-?\\s*)?(${BOOKEND_UNIT})`,
      "i"
    )
  );
  const single = body.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*-?\\s*(${BOOKEND_UNIT})`, "i"));
  const dur = range
    ? durationFromAmount(range[1], range[2], range[3])
    : single
      ? durationFromAmount(single[1], undefined, single[2])
      : null;
  if (!dur) return null;
  return {
    title,
    durationType: dur.durationType,
    durationValue: dur.durationValue,
    paceOffsetSecPerMile: /\beasy\b/i.test(body) ? 90 : null,
    effortContext: body.trim(),
  };
}

function shortRecoveryNote(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const head = flat.split(/\s*[/(;]/)[0]?.trim() || flat;
  const clipped = head.slice(0, 80);
  return clipped.charAt(0).toLowerCase() + clipped.slice(1);
}

function classifyCoachSectionLine(
  line: string
): { kind: "title" | "warmup" | "main" | "recovery" | "cooldown" | "total"; body: string } | null {
  const m = line.match(
    /^(?:[-*•]\s*)?(?:\*\*)?(Workout(?:\s+Name)?|Warm-?up|WU|Main\s+Set|Recovery|Cool-?down|CD|Total)(?:\*\*)?\s*:\s*(.*)$/i
  );
  if (!m) return null;
  const label = m[1].toLowerCase();
  const body = (m[2] ?? "").replace(/\*\*/g, "").trim();
  if (label.startsWith("workout")) return { kind: "title", body };
  if (label.startsWith("warm") || label === "wu") return { kind: "warmup", body };
  if (label.startsWith("main")) return { kind: "main", body };
  if (label.startsWith("recovery")) return { kind: "recovery", body };
  if (label.startsWith("cool") || label === "cd") return { kind: "cooldown", body };
  if (label.startsWith("total")) return { kind: "total", body };
  return null;
}

function workSegmentFromScanHit(hit: ScanMatch): ParsedPasteSegment {
  const offset = effortTextToPaceOffsetSecPerMile(hit.effortContext);
  const recovery =
    hit.repeatCount > 1 ? parseBetweenRepRecoveryFromText(hit.effortContext) : null;
  return {
    title: titleForSegment(hit.durationType, hit.effortContext, offset),
    durationType: hit.durationType,
    durationValue: hit.durationValue,
    repeatCount: hit.repeatCount > 1 ? hit.repeatCount : undefined,
    paceOffsetSecPerMile: offset,
    recoveryDurationType: recovery?.recoveryDurationType ?? null,
    recoveryDurationValue: recovery?.recoveryDurationValue ?? null,
    effortContext: hit.effortContext,
  };
}

/**
 * Labeled coach note: Workout / Warmup / Main Set / Recovery / Cooldown / Total.
 * The Workout line is a title when Main Set already has the prescription.
 */
function tryParseLabeledCoachSections(text: string): ParsedPasteWorkout | null {
  const buckets: Record<"warmup" | "main" | "recovery" | "cooldown", string[]> = {
    warmup: [],
    main: [],
    recovery: [],
    cooldown: [],
  };
  let sawStructure = false;
  let titleBody = "";
  let current: "title" | "warmup" | "main" | "recovery" | "cooldown" | "total" | null = null;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const classified = classifyCoachSectionLine(line);
    if (classified) {
      if (
        classified.kind === "warmup" ||
        classified.kind === "main" ||
        classified.kind === "cooldown"
      ) {
        sawStructure = true;
      }
      current = classified.kind;
      if (classified.kind === "title") titleBody = classified.body;
      else if (classified.kind !== "total" && classified.body) buckets[classified.kind].push(classified.body);
      continue;
    }
    if (
      current === "warmup" ||
      current === "main" ||
      current === "recovery" ||
      current === "cooldown"
    ) {
      buckets[current].push(line.replace(/^[-*•]\s*/, ""));
    }
  }

  if (!sawStructure) return null;

  const mainText = buckets.main.join("\n");
  let hits = mainText ? scanPrescriptionMatches(mainText) : [];
  if (hits.length === 0 && titleBody) hits = scanPrescriptionMatches(titleBody);
  if (hits.length === 0) return null;

  const segments: ParsedPasteSegment[] = [];
  const warmup = buckets.warmup.length
    ? parseSectionBookend(buckets.warmup.join(" "), "Warmup")
    : null;
  const cooldown = buckets.cooldown.length
    ? parseSectionBookend(buckets.cooldown.join(" "), "Cooldown")
    : null;
  if (warmup) segments.push(warmup);

  const recoveryText = buckets.recovery.join(" ").trim();
  const sectionRecovery = recoveryText ? parseBetweenRepRecoveryFromText(recoveryText) : null;
  const note = !sectionRecovery && recoveryText ? shortRecoveryNote(recoveryText) : undefined;

  for (const hit of hits) {
    const seg = workSegmentFromScanHit(hit);
    const hasTimedRecovery =
      seg.recoveryDurationValue != null && seg.recoveryDurationValue > 0;
    if ((seg.repeatCount ?? 0) > 1 && !hasTimedRecovery) {
      if (sectionRecovery) {
        seg.recoveryDurationType = sectionRecovery.recoveryDurationType;
        seg.recoveryDurationValue = sectionRecovery.recoveryDurationValue;
      } else if (note) {
        seg.betweenRepNote = note;
      }
    }
    segments.push(seg);
  }
  if (cooldown) segments.push(cooldown);

  const suggestedTitle = titleBody.replace(/\*\*/g, "").trim() || "Parsed workout";
  return {
    segments,
    suggestedTitle,
    suggestedDescription: text.replace(/\s+/g, " ").slice(0, 160),
  };
}

function parseInlineBookendSection(
  body: string,
  title: "Warmup" | "Cooldown"
): ParsedPasteSegment | null {
  const fromSection = parseSectionBookend(body, title);
  if (fromSection) return fromSection;
  const miles = body.match(/(\d+(?:\.\d+)?)\s*(?:mi|mile|miles)\b/i);
  if (!miles) return null;
  const val = parseFloat(miles[1]!);
  if (!Number.isFinite(val) || val <= 0) return null;
  return {
    title,
    durationType: "DISTANCE",
    durationValue: val,
    paceOffsetSecPerMile: /\beasy\b/i.test(body) ? 90 : null,
    effortContext: body.trim(),
  };
}

function parseRepeatSectionBody(body: string): ParsedPasteSegment[] {
  const legs: ParsedPasteSegment[] = [];
  const mileRe =
    /(\d+(?:\.\d+)?)\s*(?:mi(?:le)?s?)\s*@\s*(\d{1,2}:\d{2}(?:\s*[-–—]\s*\d{1,2}:\d{2})?)\s*(?:\/\s*mi)?/gi;
  let mm: RegExpExecArray | null;
  while ((mm = mileRe.exec(body)) !== null) {
    const miles = parseFloat(mm[1]!);
    const effortContext = mm[0].trim();
    if (!Number.isFinite(miles) || miles <= 0 || miles > 80) continue;
    if (!parseExplicitPaceSecPerMile(effortContext)) continue;
    const workN = legs.filter((l) => l.title !== "Recovery").length + 1;
    legs.push({
      title: workN === 1 ? "Mile" : `Mile ${workN}`,
      durationType: "DISTANCE",
      durationValue: miles,
      effortContext,
    });
  }
  if (legs.length === 0) {
    for (const rawLine of body.split(/\r?\n/)) {
      const line = rawLine.trim().replace(/^[-*•]\s*/, "");
      if (!line) continue;
      const lm = line.match(
        /^(?:\d+\.\s*)?(\d+(?:\.\d+)?)\s*(?:mi|mile|miles)\s*@\s*(.+)$/i
      );
      if (lm) {
        const miles = parseFloat(lm[1]!);
        if (!Number.isFinite(miles) || miles <= 0) continue;
        if (!parseExplicitPaceSecPerMile(line)) continue;
        const workN = legs.filter((l) => l.title !== "Recovery").length + 1;
        legs.push({
          title: workN === 1 ? "Mile" : `Mile ${workN}`,
          durationType: "DISTANCE",
          durationValue: miles,
          effortContext: line,
        });
        continue;
      }
      if (/\brecovery\b|\brest\b/i.test(line)) {
        const rec = parseBetweenRepRecoveryFromText(line);
        if (rec) {
          legs.push({
            title: "Recovery",
            durationType: rec.recoveryDurationType,
            durationValue: rec.recoveryDurationValue,
            effortContext: line,
          });
        }
      }
    }
  }
  const rec = parseBetweenRepRecoveryFromText(body);
  if (rec && !legs.some((l) => l.title === "Recovery")) {
    legs.push({
      title: "Recovery",
      durationType: rec.recoveryDurationType,
      durationValue: rec.recoveryDurationValue,
      effortContext: body,
    });
  }
  return legs;
}

/**
 * WARMUP / REPEAT × N / COOLDOWN sections (inline or line-broken).
 * Example:
 *   WARMUP 1 mile easy
 *   REPEAT × 2
 *     1 mile @ 6:45/mi
 *     1 mile @ 6:15/mi
 *     90 seconds recovery
 *   COOLDOWN 1 mile easy
 */
function tryParseSectionHeaderWorkout(text: string): ParsedPasteWorkout | null {
  const src = text.trim();
  if (!/\bREPEAT\s*[x×]\s*\d+/i.test(src)) return null;

  const headerRe = /\b(WARMUP|COOLDOWN|REPEAT\s*[x×]\s*(\d+))\b/gi;
  const hits: Array<{
    kind: "warmup" | "cooldown" | "repeat";
    index: number;
    len: number;
    repeatCount?: number;
  }> = [];
  let hm: RegExpExecArray | null;
  while ((hm = headerRe.exec(src)) !== null) {
    const upper = hm[1]!.toUpperCase();
    if (upper.startsWith("WARMUP")) {
      hits.push({ kind: "warmup", index: hm.index, len: hm[0].length });
    } else if (upper.startsWith("COOLDOWN")) {
      hits.push({ kind: "cooldown", index: hm.index, len: hm[0].length });
    } else {
      const rc = parseInt(hm[2] ?? "", 10);
      if (Number.isFinite(rc) && rc > 0) {
        hits.push({ kind: "repeat", index: hm.index, len: hm[0].length, repeatCount: rc });
      }
    }
  }
  if (!hits.some((h) => h.kind === "repeat")) return null;
  hits.sort((a, b) => a.index - b.index);

  const segments: ParsedPasteSegment[] = [];
  for (let i = 0; i < hits.length; i++) {
    const hit = hits[i]!;
    const body = src.slice(hit.index + hit.len, hits[i + 1]?.index ?? src.length).trim();
    if (hit.kind === "warmup") {
      const w = parseInlineBookendSection(body, "Warmup");
      if (w) segments.push(w);
      continue;
    }
    if (hit.kind === "cooldown") {
      const c = parseInlineBookendSection(body, "Cooldown");
      if (c) segments.push(c);
      continue;
    }
    const legs = parseRepeatSectionBody(body);
    if (legs.length === 0) return null;
    const repeatCount = hit.repeatCount ?? 1;
  const mainSeg: ParsedPasteSegment = {
      title: "Tempo",
      durationType: legs[0]!.durationType,
      durationValue: legs[0]!.durationValue,
      repeatCount: repeatCount > 1 ? repeatCount : undefined,
      effortContext: body,
    };
    if (legs.length >= 2) {
      mainSeg.cycleSteps = legs;
    } else if (repeatCount > 1) {
      const rec = parseBetweenRepRecoveryFromText(body);
      if (rec) {
        mainSeg.recoveryDurationType = rec.recoveryDurationType;
        mainSeg.recoveryDurationValue = rec.recoveryDurationValue;
      }
    }
    segments.push(mainSeg);
  }

  if (!segments.some((s) => (s.repeatCount ?? 0) > 1 || (s.cycleSteps?.length ?? 0) > 1)) {
    return null;
  }

  return {
    segments,
    suggestedTitle: "Tempo workout",
    suggestedDescription: src.replace(/\s+/g, " ").slice(0, 160),
  };
}

const MILE_AT_PACE_LINE =
  /^(?:[-*•]\s*)?(\d+(?:\.\d+)?)\s*(?:mi|mile|miles)\s*@\s*.+$/i;

function countMileAtPaceLines(text: string): number {
  let n = 0;
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || /^total:/i.test(t) || /^objective:/i.test(t)) continue;
    if (MILE_AT_PACE_LINE.test(t) && parseExplicitPaceSecPerMile(t)) n++;
  }
  return n;
}

/**
 * Coach contract: one segment per `- N mile @ low–high/mi` line (deterministic; no AI).
 */
export function tryParseMileAtPaceBulletLines(
  sourceText: string,
  workoutTypeHint: string = "Easy"
): ParsedPasteWorkout | null {
  const text = sourceText.trim();
  if (!text) return null;
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const segments: ParsedPasteSegment[] = [];
  let suggestedTitle = "";

  for (const line of lines) {
    if (/^total:/i.test(line) || /^objective:/i.test(line)) continue;
    const m = line.match(
      /^(?:[-*•]\s*)?(\d+(?:\.\d+)?)\s*(?:mi|mile|miles)\s*@\s*(.+)$/i
    );
    if (m) {
      const miles = parseFloat(m[1]!);
      if (!Number.isFinite(miles) || miles <= 0 || miles > 80) continue;
      if (!parseExplicitPaceSecPerMile(line)) continue;
      const mileN = segments.filter((s) => !/warm|cool/i.test(s.title)).length + 1;
      segments.push({
        title: mileN === 1 ? "Mile" : `Mile ${mileN}`,
        durationType: "DISTANCE",
        durationValue: miles,
        effortContext: line,
      });
      continue;
    }
    if (!suggestedTitle && !/^[-*•]/.test(line)) {
      const candidate = line.replace(/\*\*/g, "").trim();
      if (!/^(warmup|cooldown|repeat\s*[x×])/i.test(candidate)) {
        suggestedTitle = candidate;
      }
    }
  }

  if (segments.length === 0) return null;

  return {
    segments,
    suggestedTitle:
      suggestedTitle ||
      (workoutTypeHint === "LongRun" ? "Long run" : "Easy run"),
    suggestedDescription: text.replace(/\s+/g, " ").slice(0, 160),
  };
}

/** Tier-1: "22 miles easy", "easy 6 miles around the park" — single main distance, no repeats. */
function tryParseEasyLongProseMiles(
  sourceText: string,
  workoutTypeHint: string
): ParsedPasteWorkout | null {
  const text = sourceText.trim();
  if (!text) return null;
  if (countMileAtPaceLines(text) >= 1) return null;
  if (/\d+\s*[-–—]\s*\d+\s*[x×]/i.test(text)) return null;
  if (/(?:^|\s)\d+\s*[x×]\s*\(/i.test(text)) return null;
  if (/(?:^|\s)\d+\s*[x×]\s*\d/i.test(text)) return null;
  if (/(?:^|\s)\d+\s*[x×]\s*(?:\d+\s*m\b|400|800)/i.test(text)) return null;
  const milesMatch = text.match(/\b(\d+(?:\.\d+)?)\s*(?:mi|mile|miles)\b/i);
  if (!milesMatch) return null;
  const miles = parseFloat(milesMatch[1]!);
  if (!Number.isFinite(miles) || miles <= 0 || miles > 80) return null;

  const hint = workoutTypeHint.trim();
  const easyLong =
    hint === "Easy" ||
    hint === "LongRun" ||
    hint === "Race" ||
    /\beasy\b|\blong\s+run\b|\blong\b/i.test(text);
  if (!easyLong) return null;

  if (
    /\b(?:\d+\s*mi(?:le)?s?\s+)?(?:wu|warm\s*-?\s*up|cool\s*-?\s*down)\b/i.test(text) ||
    /\bprogressive\b/i.test(text)
  ) {
    return null;
  }

  const title =
    hint === "LongRun" || /\blong\s+run\b|\blong\b/i.test(text) ? "Long" : "Main";
  const segment: ParsedPasteSegment = {
    title,
    durationType: "DISTANCE",
    durationValue: miles,
    effortContext: text,
  };
  const compact = text.replace(/\s+/g, " ").trim();
  const suggestedTitle =
    compact.length <= 72
      ? compact
      : `${hint === "LongRun" ? "Long run" : "Easy run"} — ${miles} mi`;

  return {
    segments: [segment],
    suggestedTitle,
    suggestedDescription: compact.slice(0, 160),
  };
}

/**
 * Returns structured segments when prose contains at least one N×duration prescription.
 */
export function tryParsePastedWorkoutText(
  sourceText: string,
  workoutTypeHint: string = "Easy"
): ParsedPasteWorkout | null {
  const text = sourceText.trim();
  if (!text) return null;

  const stampedStandalone = tryParseStampedStandaloneLines(text);
  if (stampedStandalone) return stampedStandalone;

  const sectionHeader = tryParseSectionHeaderWorkout(text);
  if (sectionHeader) return sectionHeader;

  const milePaceBullets = tryParseMileAtPaceBulletLines(text, workoutTypeHint);
  if (milePaceBullets) return milePaceBullets;

  const easyLong = tryParseEasyLongProseMiles(text, workoutTypeHint);
  if (easyLong) return easyLong;

  const alternating = tryParseAlternatingMarathonBlock(text);
  if (alternating) return alternating;

  const blockParsed = tryParseCoachBlockWorkout(text);
  if (blockParsed) return blockParsed;

  const structured = tryParseCoachStructuredNote(text);
  if (structured) return structured;

  const distanceShorthand = tryParseDistanceShorthandRepeat(text);
  if (distanceShorthand) return distanceShorthand;

  const distanceCycle = tryParseDistanceCycleRepeatBlock(text);
  if (distanceCycle) return distanceCycle;

  const timeCycle = tryParseTimeCycleRepeatBlock(text);
  if (timeCycle) return timeCycle;

  const labeled = tryParseLabeledCoachSections(text);
  if (labeled) return labeled;

  const raw = scanPrescriptionMatches(text);
  if (raw.length === 0) return null;

  const workPieces: Array<{ index: number; segment: ParsedPasteSegment }> = raw.map((hit) => ({
    index: hit.index,
    segment: workSegmentFromScanHit(hit),
  }));

  const bookends = scanBookendSegments(text).filter(
    (bookend) =>
      !workPieces.some(
        (hit) => bookend.index >= hit.index && bookend.index < hit.index + 18
      )
  );

  const segments = [...workPieces, ...bookends]
    .sort((a, b) => a.index - b.index)
    .map((piece) => piece.segment);

  const summary = text.replace(/\s+/g, " ").slice(0, 160);
  const hasTempo = segments.some((s) => s.title === "Tempo" || (s.durationType === "TIME" && s.title !== "Warmup" && s.title !== "Cooldown"));
  const hasIntervals = segments.some((s) => s.title === "Intervals");
  const hasMarathonRepeats = workPieces.some(
    (hit) =>
      (hit.segment.repeatCount ?? 0) > 1 &&
      /\bmarathon\b|\bmp\b/i.test(hit.segment.effortContext ?? "")
  );
  let suggestedTitle = "Parsed workout";
  if (hasMarathonRepeats) suggestedTitle = "Marathon pace repeats";
  else if (hasTempo && hasIntervals) suggestedTitle = "Tempo + intervals";
  else if (hasTempo || workoutTypeHint === "Tempo") suggestedTitle = "Tempo workout";
  else if (hasIntervals || workoutTypeHint === "Intervals") suggestedTitle = "Track intervals";

  return {
    segments,
    suggestedTitle,
    suggestedDescription: summary,
  };
}

/** Turn parsed paste rows into API workout steps with optional 5K-resolved pace bands. */
export function materializeParsedPasteWorkoutSteps(
  parsed: ParsedPasteWorkout,
  fiveKPaceDisplay: string | null | undefined
): WorkoutStep[] {
  let anchorSec: number | null = null;
  const paceStr = fiveKPaceDisplay?.trim();
  if (paceStr) {
    try {
      anchorSec = parsePaceToSecondsPerMile(paceStr);
    } catch {
      anchorSec = null;
    }
  }

  return parsed.segments.map((seg, i) =>
    materializeOnePasteSegment(seg, i + 1, anchorSec, seg.effortContext)
  );
}

function materializeOnePasteSegment(
  seg: ParsedPasteSegment,
  stepOrder: number,
  anchorSec: number | null,
  effortContextForPace?: string
): WorkoutStep {
  let targets: WorkoutStep["targets"];
  const paceContext = effortContextForPace ?? "";
  const explicit = parseExplicitPaceSecPerMile(paceContext);
  if (explicit) {
    targets = [
      {
        type: "PACE",
        valueLow: secondsPerMileToSecondsPerKm(explicit.low),
        valueHigh: secondsPerMileToSecondsPerKm(explicit.high),
      },
    ];
  } else if (
    seg.paceOffsetSecPerMile != null &&
    Number.isFinite(seg.paceOffsetSecPerMile) &&
    anchorSec != null
  ) {
    const centerSec = Math.max(1, anchorSec + seg.paceOffsetSecPerMile);
    targets = [paceTargetFromSecondsPerMile(centerSec)];
  }

  return {
    stepOrder,
    title: seg.title,
    durationType: seg.durationType,
    durationValue: seg.durationValue,
    repeatCount: seg.repeatCount,
    targets,
    recoveryDurationType:
      seg.recoveryDurationType && seg.recoveryDurationValue != null
        ? seg.recoveryDurationType
        : null,
    recoveryDurationValue:
      seg.recoveryDurationType && seg.recoveryDurationValue != null
        ? seg.recoveryDurationValue
        : null,
  };
}

export function parsedPasteToAiGenerateResponse(
  parsed: ParsedPasteWorkout,
  fiveKPaceDisplay: string | null | undefined
): {
  segments: WorkoutStep[];
  suggestedTitle: string;
  suggestedDescription: string;
} {
  const { parsedPasteToWorkoutSteps } =
    require("@/lib/training/paste-workout-pipeline") as typeof import("@/lib/training/paste-workout-pipeline");
  return {
    segments: parsedPasteToWorkoutSteps(parsed, fiveKPaceDisplay),
    suggestedTitle: parsed.suggestedTitle,
    suggestedDescription: parsed.suggestedDescription,
  };
}
