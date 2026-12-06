import type { PacingStrategy } from "@/lib/races/race-pacing-blocks";

export type MileSplitRow = {
  label: string;
  lengthMi: number;
  paceSecPerMi: number;
  splitSec: number;
};

export function buildMileSplitRows(
  totalMiles: number,
  baseGoalPaceSecPerMi: number,
  strategy: PacingStrategy
): MileSplitRow[] {
  const rows: MileSplitRow[] = [];
  const eps = 1e-6;
  let offset = 0;

  const paceAtMidpoint = (midMi: number) => {
    const half = totalMiles / 2;
    if (strategy === "even") return baseGoalPaceSecPerMi;
    if (strategy === "negative") {
      return midMi < half - eps ? baseGoalPaceSecPerMi * 1.03 : baseGoalPaceSecPerMi * 0.97;
    }
    return midMi < half - eps ? baseGoalPaceSecPerMi * 0.97 : baseGoalPaceSecPerMi * 1.03;
  };

  let full = 0;
  while (offset + eps < totalMiles) {
    const remaining = totalMiles - offset;
    const len = remaining >= 1 ? 1 : remaining;
    const mid = offset + len / 2;
    const pace = paceAtMidpoint(mid);
    const splitSec = pace * len;
    full += 1;
    const isLast = remaining <= 1 + eps;
    const label =
      isLast && len < 1 - eps ? `Finish (${len.toFixed(2)} mi)` : `Mile ${full}`;
    rows.push({ label, lengthMi: len, paceSecPerMi: pace, splitSec });
    offset += len;
  }

  return rows;
}

export function formatSplitDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "—";
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}