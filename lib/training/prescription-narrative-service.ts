/**
 * Athlete copy on planned/instance rows — snapped from catalogue (no OpenAI).
 * `prescriptionNarrative` mirrors snapped `description` for legacy UI.
 */

import { prisma } from "@/lib/prisma";
import { snapPlannedWorkoutCatalogueCopy } from "./catalogue-copy-snap";

export async function ensurePlannedWorkoutPrescriptionNarrative(params: {
  plannedWorkoutId: string;
  athleteId: string;
}): Promise<void> {
  void params.athleteId;
  await snapPlannedWorkoutCatalogueCopy({
    plannedWorkoutId: params.plannedWorkoutId,
  });
}

export async function ensureWorkoutPrescriptionNarrative(params: {
  workoutId: string;
  athleteId: string;
}): Promise<void> {
  const workout = await prisma.workouts.findFirst({
    where: { id: params.workoutId, athleteId: params.athleteId },
    select: {
      plannedWorkoutId: true,
      catalogueWorkoutId: true,
      description: true,
      trainingIntent: true,
      prescriptionNarrative: true,
    },
  });
  if (!workout) return;

  if (workout.plannedWorkoutId) {
    await snapPlannedWorkoutCatalogueCopy({
      plannedWorkoutId: workout.plannedWorkoutId,
      catalogueWorkoutId: workout.catalogueWorkoutId,
    });
    const planned = await prisma.planned_workouts.findUnique({
      where: { id: workout.plannedWorkoutId },
      select: {
        description: true,
        trainingIntent: true,
        prescriptionNarrative: true,
      },
    });
    if (!planned) return;
    const description =
      planned.description?.trim() || planned.prescriptionNarrative?.trim() || null;
    const trainingIntent = planned.trainingIntent?.trim() || null;
    const prescriptionNarrative = description;
    const already =
      (workout.description?.trim() || workout.prescriptionNarrative?.trim()) &&
      workout.trainingIntent?.trim();
    if (already) return;
    await prisma.workouts.update({
      where: { id: params.workoutId },
      data: {
        description,
        trainingIntent,
        prescriptionNarrative,
        updatedAt: new Date(),
      },
    });
    return;
  }

  const catId = workout.catalogueWorkoutId?.trim();
  if (!catId) return;
  if (workout.prescriptionNarrative?.trim() && workout.trainingIntent?.trim()) return;

  const catalogue = await prisma.workout_catalogue.findUnique({
    where: { id: catId },
    select: { description: true, trainingIntent: true },
  });
  if (!catalogue) return;

  const description = catalogue.description?.trim() || null;
  await prisma.workouts.update({
    where: { id: params.workoutId },
    data: {
      description,
      trainingIntent: catalogue.trainingIntent?.trim() || null,
      prescriptionNarrative: description,
      updatedAt: new Date(),
    },
  });
}