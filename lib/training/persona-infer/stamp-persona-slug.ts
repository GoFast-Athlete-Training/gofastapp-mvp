import { prisma } from "@/lib/prisma";
import type { PersonaInferScores } from "@/lib/training/persona-infer/types";

export async function personaSlugForPresetId(presetId: string): Promise<string | null> {
  const preset = await prisma.training_plan_preset.findUnique({
    where: { id: presetId },
    select: { persona: { select: { slug: true } } },
  });
  return preset?.persona?.slug?.trim() || null;
}

export async function stampPersonaSlugFromPreset(opts: {
  athleteId: string;
  trainingPlanId: string;
  presetId: string;
  scores?: PersonaInferScores;
}): Promise<{ personaSlug: string | null }> {
  const slug = await personaSlugForPresetId(opts.presetId);

  await prisma.training_plans.update({
    where: { id: opts.trainingPlanId },
    data: { personaSlug: slug },
  });

  await prisma.athlete.update({
    where: { id: opts.athleteId },
    data: {
      personaSlug: slug,
      ...(opts.scores
        ? {
            trainingExperienceScore: opts.scores.trainingExperience,
            currentVolumeScore: opts.scores.currentVolume,
            currentSpeedScore: opts.scores.currentSpeed,
            currentGoalAggressivenessScore: opts.scores.currentGoalAggressiveness,
          }
        : {}),
    },
  });

  return { personaSlug: slug };
}

export async function persistPersonaScoresOnAthlete(
  athleteId: string,
  scores: PersonaInferScores
): Promise<void> {
  await prisma.athlete.update({
    where: { id: athleteId },
    data: {
      trainingExperienceScore: scores.trainingExperience,
      currentVolumeScore: scores.currentVolume,
      currentSpeedScore: scores.currentSpeed,
      currentGoalAggressivenessScore: scores.currentGoalAggressiveness,
    },
  });
}