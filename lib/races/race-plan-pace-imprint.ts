import { parsePaceToSecondsPerMile } from "@/lib/workout-generator/pace-calculator";
import type { RacePlanBlock, RacePlanDocument } from "@/lib/races/race-plan-types";

/** Half-width of Garmin pace band (sec/mi) when derived from target_pace. */
export const RACE_PLAN_DEFAULT_BAND_HALF_WIDTH_SEC_PER_MILE = 5;

export function paceBandSecPerMileFromCenter(
  centerSecPerMile: number,
  halfWidthSecPerMile: number = RACE_PLAN_DEFAULT_BAND_HALF_WIDTH_SEC_PER_MILE
): { low: number; high: number } {
  const half = Number.isFinite(halfWidthSecPerMile) && halfWidthSecPerMile >= 0 ? halfWidthSecPerMile : 5;
  const center = Math.round(centerSecPerMile);
  return {
    low: Math.max(1, center - half),
    high: Math.max(1, center + half),
  };
}

export function formatPaceMiString(secPerMile: number): string {
  const total = Math.max(1, Math.round(secPerMile));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function parseBandHalfWidthFromCsv(raw: string): number {
  const t = raw.trim();
  if (!t) return RACE_PLAN_DEFAULT_BAND_HALF_WIDTH_SEC_PER_MILE;
  const n = parseInt(t, 10);
  if (!Number.isFinite(n) || n < 0) return RACE_PLAN_DEFAULT_BAND_HALF_WIDTH_SEC_PER_MILE;
  return n;
}

function paceStringValid(pace: string): boolean {
  if (!pace.trim()) return false;
  try {
    parsePaceToSecondsPerMile(pace.trim());
    return true;
  } catch {
    return false;
  }
}

/**
 * Materialize paceLow/paceHigh from targetPace + band half-width.
 * Explicit low/high on the block are left as-is when targetPace is absent.
 * targetPace is for stack/UI — not sent to Garmin as a separate field.
 */
export function imprintRacePlanBlock(block: RacePlanBlock): RacePlanBlock {
  const target = block.targetPace?.trim() ?? "";
  if (!target || !paceStringValid(target)) {
    return block;
  }
  const half =
    block.paceBandHalfWidthSecPerMile ?? RACE_PLAN_DEFAULT_BAND_HALF_WIDTH_SEC_PER_MILE;
  const centerSec = parsePaceToSecondsPerMile(target);
  const band = paceBandSecPerMileFromCenter(centerSec, half);
  return {
    ...block,
    targetPace: target,
    paceBandHalfWidthSecPerMile: half,
    paceLow: formatPaceMiString(band.low),
    paceHigh: formatPaceMiString(band.high),
  };
}

export function imprintRacePlanDocument(doc: RacePlanDocument): RacePlanDocument {
  return {
    ...doc,
    blocks: doc.blocks.map((b) => imprintRacePlanBlock(b)),
  };
}

/** Midpoint M:SS/mi when row used explicit pace_min / pace_max. */
export function targetPaceMidpointFromBand(paceLow: string, paceHigh: string): string | undefined {
  if (!paceStringValid(paceLow) || !paceStringValid(paceHigh)) return undefined;
  const low = parsePaceToSecondsPerMile(paceLow.trim());
  const high = parsePaceToSecondsPerMile(paceHigh.trim());
  return formatPaceMiString(Math.round((low + high) / 2));
}