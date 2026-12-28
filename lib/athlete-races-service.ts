/**
 * Athlete races — claimed race snapshots (working set for training).
 * race_registry is origin only; services use athlete_races.id.
 */

import { prisma } from "@/lib/prisma";
import {
  canonicalDistanceLabelFromText,
  metersForCanonicalDistanceLabel,
} from "@/lib/training/race-distance-infer";
import { snapDistanceLabelFromMeters } from "@/lib/training/preset-distance-match";
import {
  calendarDayWritePair,
  resolveRaceDayKey,
} from "@/lib/plan-calendar-day";
import { claimableRaceWhere } from "@/lib/gofast-publishing";

const registrySelectForClaim = {
  id: true,
  name: true,
  raceDate: true,
  raceDay: true,
  distanceMeters: true,
  distanceLabel: true,
  city: true,
  state: true,
  slug: true,
  logoUrl: true,
  publishingStatus: true,
  isCancelled: true,
} as const;

export type AthleteRaceRow = {
  id: string;
  athleteId: string;
  raceRegistryId: string;
  name: string;
  raceDate: Date;
  distanceMeters: number | null;
  distanceLabel: string | null;
  city: string | null;
  state: string | null;
  slug: string | null;
  logoUrl: string | null;
  isPrimaryRace: boolean;
  selfDeclaredAt: Date;
  notifyEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type SerializedAthleteRace = AthleteRaceRow & {
  race_registry?: {
    id: string;
    slug: string | null;
    logoUrl: string | null;
    country: string | null;
    registrationUrl: string | null;
    startTime: string | null;
    distanceMeters: number | null;
    distanceLabel: string | null;
  } | null;
};

/** Start of local calendar day for upcoming-race filters. */
export function startOfLocalDay(d: Date = new Date()): Date {
  const out = new Date(d);
  out.setHours(0, 0, 0, 0);
  return out;
}

export function isUpcomingAthleteRace(raceDate: Date, now: Date = new Date()): boolean {
  return raceDate >= startOfLocalDay(now);
}

export function snapshotDataFromRegistry(race: {
  name: string;
  raceDate: Date;
  raceDay?: string | null;
  distanceMeters: number | null;
  distanceLabel: string | null;
  city: string | null;
  state: string | null;
  slug: string | null;
  logoUrl: string | null;
}) {
  const raceDay = resolveRaceDayKey(race);
  const { anchor: raceDateAnchor } = calendarDayWritePair(raceDay);
  return {
    name: race.name,
    raceDate: raceDateAnchor,
    raceDay,
    distanceMeters: race.distanceMeters,
    distanceLabel: race.distanceLabel,
    city: race.city,
    state: race.state,
    slug: race.slug,
    logoUrl: race.logoUrl,
  };
}

/** Claim a catalog race → athlete snapshot row (idempotent upsert). */
export async function claimAthleteRace(params: {
  athleteId: string;
  raceRegistryId: string;
}): Promise<SerializedAthleteRace> {
  const race = await prisma.race_registry.findFirst({
    where: claimableRaceWhere(params.athleteId, params.raceRegistryId),
    select: registrySelectForClaim,
  });
  if (!race) {
    throw new Error("Race not found");
  }

  const snapshot = snapshotDataFromRegistry(race);
  const now = new Date();

  const row = await prisma.athlete_races.upsert({
    where: {
      athleteId_raceRegistryId: {
        athleteId: params.athleteId,
        raceRegistryId: params.raceRegistryId,
      },
    },
    create: {
      athleteId: params.athleteId,
      raceRegistryId: params.raceRegistryId,
      ...snapshot,
      updatedAt: now,
    },
    update: {
      updatedAt: now,
    },
    include: {
      race_registry: {
        select: {
          id: true,
          slug: true,
          logoUrl: true,
          country: true,
          registrationUrl: true,
          startTime: true,
          distanceMeters: true,
          distanceLabel: true,
        },
      },
    },
  });

  return row;
}

export async function listAthleteRaces(athleteId: string): Promise<SerializedAthleteRace[]> {
  return prisma.athlete_races.findMany({
    where: { athleteId },
    include: {
      race_registry: {
        select: {
          id: true,
          slug: true,
          logoUrl: true,
          country: true,
          registrationUrl: true,
          startTime: true,
          distanceMeters: true,
          distanceLabel: true,
        },
      },
    },
    orderBy: { raceDate: "asc" },
  });
}

export async function getAthleteRaceForAthlete(
  athleteId: string,
  athleteRaceId: string
): Promise<SerializedAthleteRace | null> {
  return prisma.athlete_races.findFirst({
    where: { id: athleteRaceId, athleteId },
    include: {
      race_registry: {
        select: {
          id: true,
          slug: true,
          logoUrl: true,
          country: true,
          registrationUrl: true,
          startTime: true,
          distanceMeters: true,
          distanceLabel: true,
        },
      },
    },
  });
}

export async function deleteAthleteRace(params: {
  athleteId: string;
  athleteRaceId: string;
}): Promise<boolean> {
  const row = await prisma.athlete_races.findFirst({
    where: { id: params.athleteRaceId, athleteId: params.athleteId },
    select: { id: true },
  });
  if (!row) return false;
  await prisma.athlete_races.delete({ where: { id: row.id } });
  return true;
}

/** Resolve athlete race by registry for an athlete (after claim). */
export async function findAthleteRaceByRegistry(params: {
  athleteId: string;
  raceRegistryId: string;
}) {
  return prisma.athlete_races.findUnique({
    where: {
      athleteId_raceRegistryId: {
        athleteId: params.athleteId,
        raceRegistryId: params.raceRegistryId,
      },
    },
  });
}

/** Athlete sets or corrects working-set race distance (confirmed meters). */
export async function updateAthleteRaceDistance(params: {
  athleteId: string;
  athleteRaceId: string;
  distanceLabel?: string;
  distanceMeters?: number;
}): Promise<SerializedAthleteRace | null> {
  let canonical: string | null = null;
  let meters: number | null = null;

  if (
    params.distanceMeters != null &&
    Number.isFinite(Number(params.distanceMeters)) &&
    Number(params.distanceMeters) > 0
  ) {
    meters = Math.round(Number(params.distanceMeters));
    canonical = snapDistanceLabelFromMeters(meters);
  } else if (params.distanceLabel?.trim()) {
    canonical = canonicalDistanceLabelFromText(params.distanceLabel);
    if (!canonical) {
      throw new Error("Pick a standard race distance");
    }
    meters = metersForCanonicalDistanceLabel(canonical);
  } else {
    throw new Error("distanceMeters or distanceLabel is required");
  }

  if (meters == null || meters <= 0) {
    throw new Error("Pick a standard race distance");
  }
  if (!canonical) {
    canonical = snapDistanceLabelFromMeters(meters);
  }

  const existing = await getAthleteRaceForAthlete(params.athleteId, params.athleteRaceId);
  if (!existing) return null;

  return prisma.athlete_races.update({
    where: { id: existing.id },
    data: {
      distanceLabel: canonical,
      distanceMeters: meters,
      goalDistance: canonical?.toLowerCase().replace(/\s+/g, "-") ?? null,
      updatedAt: new Date(),
    },
    include: {
      race_registry: {
        select: {
          id: true,
          slug: true,
          logoUrl: true,
          country: true,
          registrationUrl: true,
          startTime: true,
          distanceMeters: true,
          distanceLabel: true,
        },
      },
    },
  });
}
