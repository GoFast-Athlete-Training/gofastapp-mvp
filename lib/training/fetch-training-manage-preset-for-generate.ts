import { internalApiHeaders } from "@/lib/internal-api-auth";
import type { PhaseWeekRow } from "@/lib/training/phase-week-pins";

export type PhaseRotationForGenerate = {
  id: string;
  name: string;
  positions: {
    cyclePosition: number;
    catalogueWorkoutId: string | null;
    distributionWeight: number;
  }[];
} | null;

/** Run-type rotation bundle (build, base, taper, or race-week phase preset). */
export type PhaseRotationBundle = {
  startLongRunMiles?: number | null;
  peakLongRunMiles?: number | null;
  peakWeeklyMiles?: number | null;
  longRunCutback?: number | null;
  weeklyMinMiles?: number | null;
  longRunConfigId?: string | null;
  easyConfigId?: string | null;
  tempoConfigId?: string | null;
  intervalsConfigId?: string | null;
  longRunConfig: PhaseRotationForGenerate;
  easyConfig: PhaseRotationForGenerate;
  tempoConfig: PhaseRotationForGenerate;
  intervalsConfig: PhaseRotationForGenerate;
};

export type TrainingManagePresetForGenerate = {
  id: string;
  slug: string;
  title: string;
  minWeeklyMiles: number;
  maxWeeklyMiles: number | null;
  /** Build-to-peak override. Null means the peak block stays at the athlete's miles. */
  peakWeeklyVolumeMiles?: number | null;
  publicDescription: string | null;
  targetDistanceLabel: string | null;
  tempoIdealDow: number;
  intervalIdealDow: number;
  longRunDefaultDow: number;
  coachPlanOverview: unknown;
  workoutStructure: unknown;
  easyRunConfig: unknown;
  baseBuild: (PhaseRotationBundle & {
    startLongRunMiles: number | null;
    peakLongRunMiles: number | null;
    peakWeeklyMiles: number | null;
    longRunCutback: number | null;
  }) | null;
  build: (PhaseRotationBundle & {
    startLongRunMiles: number | null;
    peakLongRunMiles: number | null;
    peakWeeklyMiles: number | null;
    longRunCutback: number | null;
  }) | null;
  /** Rotations from `taperPhasePreset` when linked. */
  taperPhase?: PhaseRotationBundle | null;
  /** Rotations from `raceWeekPhasePreset` when linked. */
  raceWeekPhase?: PhaseRotationBundle | null;
  taper: {
    name: string;
    weeks: PhaseWeekRow[];
    slots?: RaceWeekSlotForGenerate[];
  } | null;
  raceWeek: {
    title: string;
    slots: RaceWeekSlotForGenerate[];
  } | null;
  /** Stored race-week total. Not spread across days in this pass. */
  raceWeekMiles?: number | null;
};

export type RaceWeekSlotForGenerate = {
  offsetFromRace: number;
  runName: string;
  type: "easy" | "tempo" | "intervals" | "shakeout-easy" | "off" | "race";
  catalogueWorkoutId: string | null;
  prescribedMiles: number | null;
  shakeoutRunConfigId: string | null;
};

function trainingManageBaseUrl(): string | null {
  const base =
    process.env.GOFAST_TRAINING_MANAGE_URL?.trim() ||
    process.env.NEXT_PUBLIC_GOFAST_TRAINING_MANAGE_URL?.trim();
  return base ? base.replace(/\/$/, "") : null;
}

export async function fetchTrainingManagePresetForGenerate(
  presetId: string,
): Promise<TrainingManagePresetForGenerate | null> {
  const base = trainingManageBaseUrl();
  if (!base) return null;

  const url = `${base}/api/internal/plan-preset/${encodeURIComponent(presetId)}/for-generate`;
  try {
    const res = await fetch(url, {
      headers: internalApiHeaders(),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      success?: boolean;
      preset?: TrainingManagePresetForGenerate;
    };
    if (!json.success || !json.preset?.build) return null;
    return json.preset;
  } catch (e) {
    console.warn("[fetchTrainingManagePresetForGenerate]", e);
    return null;
  }
}
