import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type CatalogueAthleteCopySource = {
  description: string | null;
  trainingIntent: string | null;
};

export type PlannedAthleteCopyScalars = {
  description: string | null;
  trainingIntent: string | null;
  prescriptionNarrative: string | null;
};

/** Prisma fields stamped from catalogue onto planned / instance rows. */
export function plannedAthleteCopyFromCatalogue(
  entry: CatalogueAthleteCopySource | null | undefined
): PlannedAthleteCopyScalars {
  if (!entry) {
    return {
      description: null,
      trainingIntent: null,
      prescriptionNarrative: null,
    };
  }
  const description = trimOrNull(entry.description);
  const trainingIntent = trimOrNull(entry.trainingIntent);
  return {
    description,
    trainingIntent,
    prescriptionNarrative: description,
  };
}

/** @deprecated alias for updates — same scalar shape */
export const plannedAthleteCopyUpdateFromCatalogue = plannedAthleteCopyFromCatalogue;

export function instanceAthleteCopyFromPlanned(planned: {
  description: string | null;
  trainingIntent: string | null;
  prescriptionNarrative: string | null;
}): Pick<Prisma.workoutsCreateInput, "description" | "trainingIntent" | "prescriptionNarrative"> {
  const description =
    trimOrNull(planned.description) ?? trimOrNull(planned.prescriptionNarrative);
  return {
    description,
    trainingIntent: trimOrNull(planned.trainingIntent),
    prescriptionNarrative: description,
  };
}

function trimOrNull(value: string | null | undefined): string | null {
  if (value == null) return null;
  const t = value.trim();
  return t.length > 0 ? t : null;
}

export async function snapPlannedWorkoutCatalogueCopy(params: {
  plannedWorkoutId: string;
  catalogueWorkoutId?: string | null;
  force?: boolean;
}): Promise<void> {
  const planned = await prisma.planned_workouts.findUnique({
    where: { id: params.plannedWorkoutId },
    select: {
      catalogueWorkoutId: true,
      description: true,
      trainingIntent: true,
      prescriptionNarrative: true,
    },
  });
  if (!planned) return;

  const catId = (params.catalogueWorkoutId ?? planned.catalogueWorkoutId)?.trim() ?? null;
  if (!catId) return;

  const hasSnap =
    trimOrNull(planned.description) != null && trimOrNull(planned.trainingIntent) != null;
  if (hasSnap && params.force !== true) return;

  const catalogue = await prisma.workout_catalogue.findUnique({
    where: { id: catId },
    select: { description: true, trainingIntent: true },
  });
  if (!catalogue) return;

  await prisma.planned_workouts.update({
    where: { id: params.plannedWorkoutId },
    data: {
      ...plannedAthleteCopyUpdateFromCatalogue(catalogue),
      updatedAt: new Date(),
    },
  });
}