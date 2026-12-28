import type { Prisma, workout_catalogue } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { allocateUniqueCatalogueSlug } from "@/lib/training/allocate-unique-catalogue-slug";
import { newEntityId } from "@/lib/training/new-entity-id";
import { findStaffCatalogueByNameAndType } from "@/lib/training/staff-catalogue-lookup";

export function athleteDisplayLabel(athlete: {
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  gofastHandle?: string | null;
}): string {
  const name = [athlete.firstName, athlete.lastName].filter(Boolean).join(" ").trim();
  if (name) return name;
  if (athlete.gofastHandle?.trim()) return `@${athlete.gofastHandle.trim()}`;
  if (athlete.email?.trim()) return athlete.email.trim();
  return "athlete";
}

function catalogueRowData(
  source: workout_catalogue,
  opts: {
    slug: string;
    notes: string | null;
    authorType: workout_catalogue["authorType"];
    authorId: string | null;
    derivedFromCatalogueId: string;
  }
): Prisma.workout_catalogueCreateInput {
  return {
    id: newEntityId(),
    name: source.name,
    runSubType: source.runSubType,
    slug: opts.slug,
    description: source.description,
    workoutType: source.workoutType,
    segmentPaceDist:
      source.segmentPaceDist === null
        ? undefined
        : (source.segmentPaceDist as Prisma.InputJsonValue),
    warmupFraction: source.warmupFraction,
    workFraction: source.workFraction,
    cooldownFraction: source.cooldownFraction,
    workBaseReps: source.workBaseReps,
    workBaseRepMeters: source.workBaseRepMeters,
    recoveryDistanceMeters: source.recoveryDistanceMeters,
    recoveryDurationSeconds: source.recoveryDurationSeconds,
    warmupMiles: source.warmupMiles,
    warmupPaceOffsetSecPerMile: source.warmupPaceOffsetSecPerMile,
    cooldownMiles: source.cooldownMiles,
    cooldownPaceOffsetSecPerMile: source.cooldownPaceOffsetSecPerMile,
    workBaseMiles: source.workBaseMiles,
    workPaceOffsetSecPerMile: source.workPaceOffsetSecPerMile,
    workBasePaceOffsetSecPerMile: source.workBasePaceOffsetSecPerMile,
    recoveryPaceOffsetSecPerMile: source.recoveryPaceOffsetSecPerMile,
    paceAnchor: source.paceAnchor,
    mpFraction: source.mpFraction,
    mpBlockPosition: source.mpBlockPosition,
    mpBlockProgression: source.mpBlockProgression,
    mpTotalMiles: source.mpTotalMiles,
    mpPaceOffsetSecPerMile: source.mpPaceOffsetSecPerMile,
    intendedHeartRateZone: source.intendedHeartRateZone,
    intendedHRBpmLow: source.intendedHRBpmLow,
    intendedHRBpmHigh: source.intendedHRBpmHigh,
    aerobicCoefficient: source.aerobicCoefficient,
    intensityCoefficient: source.intensityCoefficient,
    intensitySustainCoefficient: source.intensitySustainCoefficient,
    aggregateIntensityCoefficient: source.aggregateIntensityCoefficient,
    authorType: opts.authorType ?? undefined,
    authorId: opts.authorId,
    publishingStatus: "published",
    derivedFromCatalogue: { connect: { id: opts.derivedFromCatalogueId } },
    notes: opts.notes,
    trainingIntent: source.trainingIntent,
    updatedAt: new Date(),
  };
}

export async function promoteAthleteCatalogueToStaff(sourceId: string): Promise<workout_catalogue> {
  const source = await prisma.workout_catalogue.findUnique({
    where: { id: sourceId },
  });

  if (!source) {
    throw new Error("NOT_FOUND");
  }
  if (source.publishingStatus !== "usergenerated") {
    throw new Error("ALREADY_STAFF");
  }
  if (!source.authorId || !source.authorType) {
    throw new Error("NOT_FOUND");
  }

  let athleteLabel = "user";
  if (source.authorType === "ATHLETE") {
    const athlete = await prisma.athlete.findUnique({
      where: { id: source.authorId },
      select: {
        firstName: true,
        lastName: true,
        email: true,
        gofastHandle: true,
      },
    });
    if (athlete) athleteLabel = athleteDisplayLabel(athlete);
  }

  const existingStaff = await findStaffCatalogueByNameAndType(
    source.name,
    source.workoutType
  );
  if (existingStaff) {
    throw new Error("DUPLICATE_STAFF_NAME");
  }

  const slug = await allocateUniqueCatalogueSlug(source.name);
  const promoteNote = `Promoted from user catalogue ${source.id} (${athleteLabel})`;
  const notes = source.notes?.trim()
    ? `${source.notes.trim()}\n${promoteNote}`
    : promoteNote;

  return prisma.workout_catalogue.create({
    data: catalogueRowData(source, {
      slug,
      notes,
      authorType: source.authorType,
      authorId: source.authorId,
      derivedFromCatalogueId: source.id,
    }),
  });
}