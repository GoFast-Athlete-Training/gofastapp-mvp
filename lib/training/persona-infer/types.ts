/** Ordinals 1–5 for persona infer scores (product band tables map raw inputs → these). */
export type PersonaScoreOrdinal = 1 | 2 | 3 | 4 | 5;

export type PersonaInferScores = {
  trainingExperience: PersonaScoreOrdinal;
  currentVolume: PersonaScoreOrdinal;
  currentSpeed: PersonaScoreOrdinal;
  currentGoalAggressiveness: PersonaScoreOrdinal;
};

export type PersonaCatalogCoords = {
  id: string;
  slug: string;
  title: string;
  trainingExperienceScore: number | null;
  currentVolumeScore: number | null;
  currentSpeedScore: number | null;
  currentGoalAggressivenessScore: number | null;
};

export type PersonaPresetMatchResult = {
  presetId: string;
  presetSlug: string;
  personaId: string | null;
  personaSlug: string | null;
  personaTitle: string | null;
  scores: PersonaInferScores;
  distanceLabel: string | null;
};