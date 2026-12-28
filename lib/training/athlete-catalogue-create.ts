import type { WorkoutType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { bodyToCatalogueRow } from "@/lib/training/catalogue-row";
import { newEntityId } from "@/lib/training/new-entity-id";
import { parseWorkoutType } from "@/lib/training/catalogue-row";
import { allocateUniqueCatalogueSlug } from "@/lib/training/allocate-unique-catalogue-slug";
import { USER_GENERATED_STATUS } from "@/lib/gofast-publishing";
import { legacyCatalogueToWorkoutBody } from "@/lib/training/catalogue-legacy-to-workout-body";

const ALLOWED_TYPES = new Set<WorkoutType>([
  "Easy",
  "Tempo",
  "Intervals",
  "LongRun",
  "Race",
]);

export type AthleteCatalogueWorkoutType = Exclude<WorkoutType, "SpeedDuration">;

export type CreateAthleteCatalogueInput = {
  athleteId: string;
  name: string;
  description?: string | null;
  workoutType: AthleteCatalogueWorkoutType;
  /** Parsed catalogue fields from AI parse or bodyToCatalogueRow-compatible body. */
  parsedFields?: Record<string, unknown>;
};

export const athleteCatalogueBrowseSelect = {
  id: true,
  title: true,
  description: true,
  workoutType: true,
  workoutBody: true,
  authorType: true,
  authorId: true,
  publishingStatus: true,
} as const;

export function defaultFieldsForType(workoutType: AthleteCatalogueWorkoutType) {
  if (workoutType === "Easy") {
    return {
      warmupMiles: null,
      cooldownMiles: null,
      workBaseMiles: 6,
      workBaseReps: null,
      workBaseRepMeters: null,
      recoveryDistanceMeters: null,
      workPaceOffsetSecPerMile: null,
      workBasePaceOffsetSecPerMile: null,
    };
  }
  if (workoutType === "LongRun") {
    return {
      warmupMiles: null,
      cooldownMiles: null,
      workBaseMiles: 14,
      workBaseReps: null,
      workBaseRepMeters: null,
      recoveryDistanceMeters: null,
      workPaceOffsetSecPerMile: null,
      workBasePaceOffsetSecPerMile: null,
    };
  }
  if (workoutType === "Race") {
    return {
      warmupMiles: null,
      cooldownMiles: null,
      workBaseMiles: 26.2,
      workBaseReps: null,
      workBaseRepMeters: null,
      recoveryDistanceMeters: null,
      workPaceOffsetSecPerMile: null,
      workBasePaceOffsetSecPerMile: null,
    };
  }
  if (workoutType === "Tempo") {
    return {
      warmupMiles: 1.5,
      cooldownMiles: 1.0,
      workBaseMiles: 4.0,
      workPaceOffsetSecPerMile: 30,
      workBaseReps: null,
      workBaseRepMeters: null,
      recoveryDistanceMeters: null,
      workBasePaceOffsetSecPerMile: null,
    };
  }
  return {
    warmupMiles: 1.5,
    cooldownMiles: 1.5,
    workBaseReps: 6,
    workBaseRepMeters: 800,
    recoveryDistanceMeters: 400,
    workBasePaceOffsetSecPerMile: -30,
    workBaseMiles: null,
    workPaceOffsetSecPerMile: null,
  };
}

export async function createAthleteCatalogueWorkout(input: CreateAthleteCatalogueInput) {
  const title = input.name.trim();
  if (!title) {
    throw new Error("Workout title is required");
  }
  if (!ALLOWED_TYPES.has(input.workoutType)) {
    throw new Error("Unsupported workout type for athlete catalogue");
  }

  const description = input.description?.trim() || null;

  const existing = await prisma.workout_catalogue.findFirst({
    where: athleteLibraryWhere(input.athleteId, { title, workoutType: input.workoutType }),
    select: { id: true },
  });
  if (existing) {
    throw new Error("You already have a workout with this title");
  }

  const now = new Date();
  const slug = await allocateUniqueCatalogueSlug(title);
  const authorship = {
    authorType: "ATHLETE" as const,
    authorId: input.athleteId,
    publishingStatus: USER_GENERATED_STATUS,
    slug,
  };
  let rowData: Record<string, unknown>;

  if (input.parsedFields && Object.keys(input.parsedFields).length > 0) {
    const merged = {
      ...input.parsedFields,
      title,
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
      title,
      description,
      workoutType: input.workoutType,
      ...authorship,
      workoutBody: legacyCatalogueToWorkoutBody({
        workoutType: input.workoutType,
        ...defaults,
      }),
      updatedAt: now,
    };
  }

  if (!("id" in rowData) || !rowData.id) {
    rowData.id = newEntityId();
  }
  if (!("workoutBody" in rowData) || !rowData.workoutBody) {
    rowData.workoutBody = legacyCatalogueToWorkoutBody({
      workoutType: input.workoutType,
      ...defaultFieldsForType(input.workoutType),
    });
  }

  return prisma.workout_catalogue.create({
    data: rowData as Parameters<typeof prisma.workout_catalogue.create>[0]["data"],
    select: athleteCatalogueBrowseSelect,
  });
}

/** Upsert athlete catalogue row by name + type (library save from builder). */
export async function upsertAthleteCatalogueWorkout(input: CreateAthleteCatalogueInput) {
  const title = input.name.trim();
  if (!title) throw new Error("Workout title is required");
  const existing = await prisma.workout_catalogue.findFirst({
    where: athleteLibraryWhere(input.athleteId, { title, workoutType: input.workoutType }),
    select: { id: true },
  });
  if (existing) {
    const description = input.description?.trim() || null;
    let patch: Record<string, unknown> = { updatedAt: new Date(), description };
    if (input.parsedFields && Object.keys(input.parsedFields).length > 0) {
      const merged = {
        ...input.parsedFields,
        title,
        workoutType: input.workoutType,
        description: description ?? input.parsedFields.description ?? null,
      };
      const parsed = bodyToCatalogueRow(merged);
      if (!parsed.ok) throw new Error(parsed.error);
      patch = {
        ...parsed.data,
        authorType: "ATHLETE",
        authorId: input.athleteId,
        updatedAt: new Date(),
      };
    }
    return prisma.workout_catalogue.update({
      where: { id: existing.id },
      data: patch as Parameters<typeof prisma.workout_catalogue.update>[0]["data"],
      select: athleteCatalogueBrowseSelect,
    });
  }
  return createAthleteCatalogueWorkout(input);
}

export function athleteLibraryWhere(
  athleteId: string,
  extra?: {
    title?: string;
    workoutType?: WorkoutType;
    id?: string;
  }
) {
  return {
    publishingStatus: USER_GENERATED_STATUS,
    authorType: "ATHLETE" as const,
    authorId: athleteId,
    ...extra,
  };
}

export function parseAthleteCatalogueWorkoutType(
  raw: unknown
): AthleteCatalogueWorkoutType | null {
  const wt = parseWorkoutType(raw);
  if (!wt || !ALLOWED_TYPES.has(wt)) return null;
  return wt;
}
