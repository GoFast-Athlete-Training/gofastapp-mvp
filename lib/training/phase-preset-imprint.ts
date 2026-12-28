import type { Prisma, WorkoutType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { PhaseRotationRef } from "@/lib/training/workout-body-types";
import type { PhaseRotationForGenerate } from "@/lib/training/fetch-training-manage-preset-for-generate";

export type PhaseWorkoutSelection = {
  runType: WorkoutType;
  sortOrder: number;
  catalogueWorkoutId: string;
};

const ROTATION_FIELD: Record<
  WorkoutType,
  "easyRotation" | "tempoRotation" | "intervalsRotation" | "longRunRotation" | null
> = {
  Easy: "easyRotation",
  Tempo: "tempoRotation",
  Intervals: "intervalsRotation",
  LongRun: "longRunRotation",
  Race: null,
};

function rotationJsonFromSelections(
  selections: PhaseWorkoutSelection[]
): Pick<
  Prisma.phase_presetUpdateInput,
  "easyRotation" | "tempoRotation" | "intervalsRotation" | "longRunRotation"
> {
  const byType = new Map<WorkoutType, PhaseRotationRef[]>();
  for (const s of selections) {
    const list = byType.get(s.runType) ?? [];
    list.push({ catalogueWorkoutId: s.catalogueWorkoutId });
    byType.set(s.runType, list);
  }
  const out: Prisma.phase_presetUpdateInput = {};
  for (const [runType, field] of Object.entries(ROTATION_FIELD)) {
    if (!field) continue;
    const refs = byType.get(runType as WorkoutType);
    if (refs) (out as Record<string, unknown>)[field] = refs;
  }
  return out;
}

/** Write junction rows + rotation JSON atomically. */
export async function syncPhasePresetImprint(
  phasePresetId: string,
  selections: PhaseWorkoutSelection[]
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.phase_preset_workout.deleteMany({ where: { phasePresetId } });
    for (const s of selections) {
      await tx.phase_preset_workout.create({
        data: {
          phasePresetId,
          runType: s.runType,
          sortOrder: s.sortOrder,
          catalogueWorkoutId: s.catalogueWorkoutId,
        },
      });
    }
    await tx.phase_preset.update({
      where: { id: phasePresetId },
      data: rotationJsonFromSelections(selections),
    });
  });
}

export function phaseRotationFromJunctionRows(
  rows: { runType: WorkoutType; sortOrder: number; catalogueWorkoutId: string; distributionWeight?: number }[]
): {
  longRunConfig: PhaseRotationForGenerate;
  easyConfig: PhaseRotationForGenerate;
  tempoConfig: PhaseRotationForGenerate;
  intervalsConfig: PhaseRotationForGenerate;
} {
  const bucket = (runType: WorkoutType) => {
    const positions = rows
      .filter((r) => r.runType === runType)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((r, i) => ({
        cyclePosition: r.sortOrder ?? i + 1,
        catalogueWorkoutId: r.catalogueWorkoutId,
        distributionWeight: r.distributionWeight ?? 1,
      }));
    if (positions.length === 0) return null;
    return { id: `phase-imprint-${runType}`, name: runType, positions };
  };
  return {
    longRunConfig: bucket("LongRun"),
    easyConfig: bucket("Easy"),
    tempoConfig: bucket("Tempo"),
    intervalsConfig: bucket("Intervals"),
  };
}

export async function loadPhaseImprintRotations(phasePresetId: string): Promise<ReturnType<
  typeof phaseRotationFromJunctionRows
> | null> {
  const rows = await prisma.phase_preset_workout.findMany({
    where: { phasePresetId },
    orderBy: [{ runType: "asc" }, { sortOrder: "asc" }],
    select: {
      runType: true,
      sortOrder: true,
      catalogueWorkoutId: true,
    },
  });
  if (rows.length === 0) return null;
  return phaseRotationFromJunctionRows(rows);
}

/** Shared phase-week index across run types (0-based week in phase). */
export function phaseWeekCycleIndex(phaseWeekIndex: number, rotationLength: number): number {
  if (rotationLength <= 0) return 0;
  return ((phaseWeekIndex % rotationLength) + rotationLength) % rotationLength;
}