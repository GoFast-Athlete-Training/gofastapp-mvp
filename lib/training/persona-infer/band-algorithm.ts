/**
 * Deterministic score bands — product law; replace rows without changing matcher shape.
 * Python layer may own the same table later.
 */

import type { PersonaInferScores, PersonaScoreOrdinal } from "@/lib/training/persona-infer/types";

function clampOrdinal(n: number): PersonaScoreOrdinal {
  if (!Number.isFinite(n)) return 3;
  return Math.max(1, Math.min(5, Math.round(n))) as PersonaScoreOrdinal;
}

/** Current weekly miles → volume score (not goal peak week). */
export function volumeScoreFromWeeklyMiles(
  weeklyMiles: number | null | undefined,
  longRunMiles: number | null | undefined
): PersonaScoreOrdinal {
  const w = weeklyMiles != null && Number.isFinite(weeklyMiles) ? weeklyMiles : null;
  const lr = longRunMiles != null && Number.isFinite(longRunMiles) ? longRunMiles : null;
  const signal = w ?? (lr != null ? lr / 0.3 : null);
  if (signal == null || signal <= 0) return 1;
  if (signal < 12) return 1;
  if (signal < 20) return 2;
  if (signal < 30) return 3;
  if (signal < 45) return 4;
  return 5;
}

/** 5k pace sec/mi — faster athletes get higher speed score (current fitness, not goal-relative). */
export function speedScoreFromFiveKSecPerMile(secPerMile: number | null): PersonaScoreOrdinal {
  if (secPerMile == null || !Number.isFinite(secPerMile) || secPerMile <= 0) return 3;
  if (secPerMile > 540) return 1;
  if (secPerMile > 480) return 2;
  if (secPerMile > 420) return 3;
  if (secPerMile > 360) return 4;
  return 5;
}

/** Structured training: years + completed races (+ light utterance hints). */
export function trainingExperienceScoreFromSignals(input: {
  yearsRunning: number | null | undefined;
  marathonsCompleted: number | null | undefined;
  halfMarathonsCompleted: number | null | undefined;
  ultrasCompleted: number | null | undefined;
  trainingHistoryUtterance?: string | null;
}): PersonaScoreOrdinal {
  const races =
    (input.marathonsCompleted ?? 0) +
    (input.halfMarathonsCompleted ?? 0) +
    (input.ultrasCompleted ?? 0);
  const years = input.yearsRunning ?? 0;
  let raw = 1;
  if (races >= 5 || years >= 8) raw = 5;
  else if (races >= 3 || years >= 5) raw = 4;
  else if (races >= 1 || years >= 2) raw = 3;
  else if (years >= 1) raw = 2;

  const blob = (input.trainingHistoryUtterance ?? "").toLowerCase();
  if (/\b(tempo|interval|track|speedwork|structured|workout)\b/.test(blob)) {
    raw = Math.min(5, raw + 1);
  }
  if (/\b(couch|never run|new to running|just started)\b/.test(blob)) {
    raw = Math.max(1, raw - 1);
  }
  return clampOrdinal(raw);
}

/**
 * Goal aggressiveness for this block — target week vs current, goal pace gap.
 * weeklyVolumeKey peak bands are goal-side ambition, not current mpw.
 */
export function goalAggressivenessScoreFromSignals(input: {
  currentVolume: PersonaScoreOrdinal;
  weeklyMileageTarget: number | null | undefined;
  currentWeeklyMiles: number | null | undefined;
  racingForFun?: boolean;
  goalSecPerMile: number | null;
  currentFiveKSecPerMile: number | null;
}): PersonaScoreOrdinal {
  if (input.racingForFun) return 1;
  let raw = 3;
  const cur = input.currentWeeklyMiles;
  const target = input.weeklyMileageTarget;
  if (cur != null && target != null && cur > 0 && target > 0) {
    const ratio = target / cur;
    if (ratio >= 1.35) raw = 5;
    else if (ratio >= 1.15) raw = 4;
    else if (ratio <= 1.02) raw = 2;
    else if (ratio < 0.95) raw = 1;
  } else {
    raw = clampOrdinal(input.currentVolume + 1);
  }

  if (
    input.goalSecPerMile != null &&
    input.currentFiveKSecPerMile != null &&
    input.goalSecPerMile > 0 &&
    input.currentFiveKSecPerMile > 0
  ) {
    const gap = input.currentFiveKSecPerMile - input.goalSecPerMile;
    if (gap > 45) raw = Math.max(1, raw - 1);
    if (gap < -15) raw = Math.min(5, raw + 1);
  }
  return clampOrdinal(raw);
}

export function assemblePersonaScores(parts: PersonaInferScores): PersonaInferScores {
  return {
    trainingExperience: clampOrdinal(parts.trainingExperience),
    currentVolume: clampOrdinal(parts.currentVolume),
    currentSpeed: clampOrdinal(parts.currentSpeed),
    currentGoalAggressiveness: clampOrdinal(parts.currentGoalAggressiveness),
  };
}