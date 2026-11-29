import type { coach_presets } from "@prisma/client";

/** Phase A: stub coach presets — serialize list/detail without athlete-only fields. */
export function serializeCoachPresetForApi(row: coach_presets) {
  return {
    id: row.id,
    coachId: row.coachId,
    title: row.title,
    description: row.description,
    objectiveOfPlan: row.objectiveOfPlan,
    workoutStructure: row.workoutStructure,
    coachPlanOverview: row.coachPlanOverview,
    longRunCycleWeeks: row.longRunCycleWeeks,
    minWeeklyMiles: row.minWeeklyMiles,
    maxWeeklyMiles: row.maxWeeklyMiles,
    baseLongRunPoolMiles: row.baseLongRunPoolMiles,
    peakLongRunPoolMiles: row.peakLongRunPoolMiles,
    taperLongRunPoolMiles: row.taperLongRunPoolMiles,
    longRunConfigId: row.longRunConfigId,
    intervalsConfigId: row.intervalsConfigId,
    tempoConfigId: row.tempoConfigId,
    easyConfigId: row.easyConfigId,
    sourcePresetId: row.sourcePresetId,
    buildStep: "stub" as const,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}