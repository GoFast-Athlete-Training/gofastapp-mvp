import type { Prisma } from "@prisma/client";

/**
 * One-table publishing law.
 *
 * workout_catalogue and race_registry stay the tables every caller already hits.
 * Visibility is publishingStatus. Authorship is authorType + authorId from the session.
 * Promote copies onto the same table. Owner FKs and race isActive were the old boundary.
 */

/** Globally visible staff catalogue / race catalog rows. */
export const PUBLISHED_STATUS = "published" as const;
export const USER_GENERATED_STATUS = "usergenerated" as const;
export const DRAFT_STATUS = "draft" as const;

/** Published, not cancelled. Hub, public course, and staff catalog reads. */
export function publishedRaceWhere(
  extra?: Prisma.race_registryWhereInput
): Prisma.race_registryWhereInput {
  return {
    publishingStatus: PUBLISHED_STATUS,
    isCancelled: false,
    ...extra,
  };
}

/**
 * Public Discover / Find catalog: staff-promoted registry rows only.
 */
export function discoverCatalogWhere(
  extra?: Prisma.race_registryWhereInput
): Prisma.race_registryWhereInput {
  return publishedRaceWhere({
    companyRaceId: { not: null },
    sourceDiscoveryReady: true,
    ...extra,
  });
}

/** User-scoped personal registry row — not listed in Discover. */
export function userScopedRegistryWhere(
  extra?: Prisma.race_registryWhereInput
): Prisma.race_registryWhereInput {
  return {
    publishingStatus: USER_GENERATED_STATUS,
    authorType: "ATHLETE",
    ...extra,
  };
}

/** Staff / plan / CSV / ingest SOT. */
export function publishedCatalogueWhere(
  extra?: Prisma.workout_catalogueWhereInput
): Prisma.workout_catalogueWhereInput {
  return {
    publishingStatus: PUBLISHED_STATUS,
    ...extra,
  };
}

/** Athlete library submissions waiting for promote. */
export function athleteCatalogueSubmissionWhere(
  extra?: Prisma.workout_catalogueWhereInput
): Prisma.workout_catalogueWhereInput {
  return {
    publishingStatus: USER_GENERATED_STATUS,
    authorType: "ATHLETE",
    ...extra,
  };
}

/** Athlete picker: universal published + this athlete's library rows. */
export function athleteCatalogueBrowseWhere(
  athleteId: string,
  extra?: Prisma.workout_catalogueWhereInput
): Prisma.workout_catalogueWhereInput {
  return {
    ...extra,
    OR: [
      { publishingStatus: PUBLISHED_STATUS },
      {
        publishingStatus: USER_GENERATED_STATUS,
        authorType: "ATHLETE",
        authorId: athleteId,
      },
    ],
  };
}

/** Coach picker: universal published + this coach's library rows. */
export function coachCatalogueBrowseWhere(
  coachId: string,
  extra?: Prisma.workout_catalogueWhereInput
): Prisma.workout_catalogueWhereInput {
  return {
    ...extra,
    OR: [
      { publishingStatus: PUBLISHED_STATUS },
      {
        publishingStatus: USER_GENERATED_STATUS,
        authorType: "COACH",
        authorId: coachId,
      },
    ],
  };
}

/**
 * Claim / use: row exists and is not cancelled.
 * Published catalog rows, or this athlete's own usergenerated row.
 */
export function claimableRaceWhere(
  athleteId: string,
  raceRegistryId: string
): Prisma.race_registryWhereInput {
  return {
    id: raceRegistryId,
    isCancelled: false,
    OR: [
      { publishingStatus: PUBLISHED_STATUS },
      {
        publishingStatus: USER_GENERATED_STATUS,
        authorType: "ATHLETE",
        authorId: athleteId,
      },
    ],
  };
}
