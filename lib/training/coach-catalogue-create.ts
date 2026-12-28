import type { WorkoutType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { bodyToCatalogueRow } from "@/lib/training/catalogue-row";
import { newEntityId } from "@/lib/training/new-entity-id";
import { PACE_ANCHOR_CURRENT_BUILDUP } from "@/lib/training/goal-pace-calculator";
import {
  athleteCatalogueBrowseSelect,
  defaultFieldsForType,
} from "@/lib/training/athlete-catalogue-create";
import { allocateUniqueCatalogueSlug } from "@/lib/training/allocate-unique-catalogue-slug";
import { USER_GENERATED_STATUS } from "@/lib/gofast-publishing";

const ALLOWED_TYPES = new Set<WorkoutType>(["Tempo", "Intervals"]);

export type CreateCoachCatalogueInput = {
  coachId: string;
  name: string;
  description?: string | null;
  workoutType: "Tempo" | "Intervals";
  parsedFields?: Record<string, unknown>;
};

export const coachCatalogueBrowseSelect = {
  ...athleteCatalogueBrowseSelect,
};

export function coachLibraryWhere(
  coachId: string,
  extra?: { name?: string; workoutType?: WorkoutType; id?: string }
) {
  return {
    publishingStatus: USER_GENERATED_STATUS,
    authorType: "COACH" as const,
    authorId: coachId,
    ...extra,
  };
}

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
    where: coachLibraryWhere(input.coachId, { name, workoutType: input.workoutType }),
    select: { id: true },
  });
  if (existing) {
    throw new Error("You already have a workout with this name");
  }

  const now = new Date();
  const slug = await allocateUniqueCatalogueSlug(name);
  const authorship = {
    authorType: "COACH" as const,
    authorId: input.coachId,
    publishingStatus: USER_GENERATED_STATUS,
    slug,
  };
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
      ...authorship,
      updatedAt: now,
    };
  } else {
    const defaults = defaultFieldsForType(input.workoutType);
    rowData = {
      id: newEntityId(),
      name,
      description,
      workoutType: input.workoutType,
      ...authorship,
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