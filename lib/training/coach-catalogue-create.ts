import type { WorkoutType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { bodyToCatalogueRow } from "@/lib/training/catalogue-row";
import { newEntityId } from "@/lib/training/new-entity-id";
import { PACE_ANCHOR_CURRENT_BUILDUP } from "@/lib/training/goal-pace-calculator";
import {
  athleteCatalogueBrowseSelect,
  defaultFieldsForType,
} from "@/lib/training/athlete-catalogue-create";

const ALLOWED_TYPES = new Set<WorkoutType>(["Tempo", "Intervals"]);

export type CreateCoachCatalogueInput = {
  coachId: string;
  name: string;
  description?: string | null;
  workoutType: "Tempo" | "Intervals";
  parsedFields?: Record<string, unknown>;
};

/** Browse select includes ownerCoachId when coach-owned. */
export const coachCatalogueBrowseSelect = {
  ...athleteCatalogueBrowseSelect,
  ownerAthleteId: true,
  ownerCoachId: true,
};

export async function createCoachCatalogueWorkout(input: CreateCoachCatalogueInput) {
  const name = input.name.trim();
  if (!name) {
    throw new Error("Workout name is required");
  }
  if (!ALLOWED_TYPES.has(input.workoutType)) {
    throw new Error("Only Tempo and Intervals workouts can be created here");
  }

  const description = input.description?.trim() || null;

  const existing = await prisma.workout_catalogue.findFirst({
    where: {
      name,
      workoutType: input.workoutType,
      ownerCoachId: input.coachId,
    },
    select: { id: true },
  });
  if (existing) {
    throw new Error("You already have a workout with this name");
  }

  const now = new Date();
  let rowData: Record<string, unknown>;

  if (input.parsedFields && Object.keys(input.parsedFields).length > 0) {
    const merged = {
      ...input.parsedFields,
      name,
      workoutType: input.workoutType,
      description: description ?? input.parsedFields.description ?? null,
    };
    const parsed = bodyToCatalogueRow(merged);
    if (!parsed.ok) {
      throw new Error(parsed.error);
    }
    rowData = {
      ...parsed.data,
      ownerCoachId: input.coachId,
      ownerAthleteId: null,
      updatedAt: now,
    };
  } else {
    const defaults = defaultFieldsForType(input.workoutType);
    rowData = {
      id: newEntityId(),
      name,
      description,
      workoutType: input.workoutType,
      ownerCoachId: input.coachId,
      ownerAthleteId: null,
      paceAnchor: PACE_ANCHOR_CURRENT_BUILDUP,
      mpBlockProgression: "flat",
      updatedAt: now,
      ...defaults,
    };
  }

  if (!("id" in rowData) || !rowData.id) {
    rowData.id = newEntityId();
  }
  if (!("paceAnchor" in rowData) || !rowData.paceAnchor) {
    rowData.paceAnchor = PACE_ANCHOR_CURRENT_BUILDUP;
  }
  if (!("mpBlockProgression" in rowData) || !rowData.mpBlockProgression) {
    rowData.mpBlockProgression = "flat";
  }

  return prisma.workout_catalogue.create({
    data: rowData as Parameters<typeof prisma.workout_catalogue.create>[0]["data"],
    select: coachCatalogueBrowseSelect,
  });
}