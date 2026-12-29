import { derivePersonaScores, type DerivePersonaScoresInput } from "@/lib/training/persona-infer/derive-persona-scores";
import { matchPresetFromPersonaScores } from "@/lib/training/persona-infer/preset-matcher";
import { persistPersonaScoresOnAthlete } from "@/lib/training/persona-infer/stamp-persona-slug";
import type { PersonaPresetMatchResult } from "@/lib/training/persona-infer/types";

/**
 * Scores → algorithm ordinals → matcher. Does not stamp slug unless caller does.
 */
export async function runPersonaPresetMatch(opts: {
  athleteId: string;
  deriveInput: DerivePersonaScoresInput;
  targetDistanceLabel?: string | null;
  presetId?: string | null;
  persistScores?: boolean;
}): Promise<PersonaPresetMatchResult | null> {
  const scores = derivePersonaScores(opts.deriveInput);
  if (opts.persistScores !== false) {
    await persistPersonaScoresOnAthlete(opts.athleteId, scores);
  }
  return matchPresetFromPersonaScores({
    scores,
    targetDistanceLabel: opts.targetDistanceLabel,
    presetId: opts.presetId,
  });
}