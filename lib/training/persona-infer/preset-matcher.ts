import { prisma } from "@/lib/prisma";
import type {
  PersonaCatalogCoords,
  PersonaInferScores,
  PersonaPresetMatchResult,
} from "@/lib/training/persona-infer/types";

const SCORE_TO_PERSONA_FIELD: Record<
  keyof PersonaInferScores,
  keyof Pick<
    PersonaCatalogCoords,
    | "trainingExperienceScore"
    | "currentVolumeScore"
    | "currentSpeedScore"
    | "currentGoalAggressivenessScore"
  >
> = {
  trainingExperience: "trainingExperienceScore",
  currentVolume: "currentVolumeScore",
  currentSpeed: "currentSpeedScore",
  currentGoalAggressiveness: "currentGoalAggressivenessScore",
};

function coordDistance(
  scores: PersonaInferScores,
  persona: PersonaCatalogCoords
): number | null {
  let sum = 0;
  let used = 0;
  for (const key of Object.keys(SCORE_TO_PERSONA_FIELD) as (keyof PersonaInferScores)[]) {
    const field = SCORE_TO_PERSONA_FIELD[key];
    const target = persona[field];
    if (target == null || !Number.isFinite(target)) continue;
    sum += Math.abs(scores[key] - target);
    used += 1;
  }
  if (used === 0) return null;
  return sum / used;
}

function normalizeDistanceLabel(label: string | null | undefined): string {
  return (label ?? "").trim().toLowerCase();
}

function presetMatchesDistance(
  presetLabel: string | null | undefined,
  targetLabel: string | null | undefined
): boolean {
  const p = normalizeDistanceLabel(presetLabel);
  const t = normalizeDistanceLabel(targetLabel);
  if (!t) return true;
  if (!p) return true;
  if (p === t) return true;
  if (p.includes(t) || t.includes(p)) return true;
  return false;
}

export async function matchPresetFromPersonaScores(opts: {
  scores: PersonaInferScores;
  targetDistanceLabel?: string | null;
  /** When set, only consider this preset (e.g. athlete already picked). */
  presetId?: string | null;
}): Promise<PersonaPresetMatchResult | null> {
  const presets = await prisma.training_plan_preset.findMany({
    where: opts.presetId ? { id: opts.presetId } : undefined,
    select: {
      id: true,
      slug: true,
      targetDistanceLabel: true,
      personaId: true,
      persona: {
        select: {
          id: true,
          slug: true,
          title: true,
          trainingExperienceScore: true,
          currentVolumeScore: true,
          currentSpeedScore: true,
          currentGoalAggressivenessScore: true,
        },
      },
    },
  });

  const filtered = presets.filter((p) =>
    presetMatchesDistance(p.targetDistanceLabel, opts.targetDistanceLabel)
  );

  if (filtered.length === 0) return null;

  type Candidate = {
    preset: (typeof filtered)[number];
    dist: number;
  };
  const candidates: Candidate[] = [];

  for (const preset of filtered) {
    if (!preset.persona) {
      candidates.push({ preset, dist: 99 });
      continue;
    }
    const personaCoords: PersonaCatalogCoords = {
      id: preset.persona.id,
      slug: preset.persona.slug,
      title: preset.persona.title,
      trainingExperienceScore: preset.persona.trainingExperienceScore,
      currentVolumeScore: preset.persona.currentVolumeScore,
      currentSpeedScore: preset.persona.currentSpeedScore,
      currentGoalAggressivenessScore: preset.persona.currentGoalAggressivenessScore,
    };
    const dist = coordDistance(opts.scores, personaCoords);
    if (dist == null) {
      candidates.push({ preset, dist: 50 });
    } else {
      candidates.push({ preset, dist });
    }
  }

  candidates.sort((a, b) => a.dist - b.dist);
  const best = candidates[0];
  if (!best) return null;

  return {
    presetId: best.preset.id,
    presetSlug: best.preset.slug,
    personaId: best.preset.persona?.id ?? null,
    personaSlug: best.preset.persona?.slug ?? null,
    personaTitle: best.preset.persona?.title ?? null,
    scores: opts.scores,
    distanceLabel: opts.targetDistanceLabel ?? best.preset.targetDistanceLabel,
  };
}