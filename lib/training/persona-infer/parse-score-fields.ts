export function parsePersonaScoreField(raw: unknown): number | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.max(1, Math.min(5, Math.round(n)));
}

export function personaScoreFieldsFromBody(body: Record<string, unknown>): {
  trainingExperienceScore?: number | null;
  currentVolumeScore?: number | null;
  currentSpeedScore?: number | null;
  currentGoalAggressivenessScore?: number | null;
} {
  const out: {
    trainingExperienceScore?: number | null;
    currentVolumeScore?: number | null;
    currentSpeedScore?: number | null;
    currentGoalAggressivenessScore?: number | null;
  } = {};
  if ("trainingExperienceScore" in body) {
    out.trainingExperienceScore = parsePersonaScoreField(body.trainingExperienceScore) ?? null;
  }
  if ("currentVolumeScore" in body) {
    out.currentVolumeScore = parsePersonaScoreField(body.currentVolumeScore) ?? null;
  }
  if ("currentSpeedScore" in body) {
    out.currentSpeedScore = parsePersonaScoreField(body.currentSpeedScore) ?? null;
  }
  if ("currentGoalAggressivenessScore" in body) {
    out.currentGoalAggressivenessScore =
      parsePersonaScoreField(body.currentGoalAggressivenessScore) ?? null;
  }
  return out;
}