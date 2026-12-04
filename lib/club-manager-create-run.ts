import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { generateUniqueCityRunSlug } from '@/lib/slug-utils';
import { parseRunTotalMiles } from '@/lib/parse-run-total-miles';
import { resolveCityRunType } from '@/lib/city-run-type';
import { inferRegionSlugFromCitySlug } from '@/lib/region-slug';
import { isDateKey } from '@/lib/calendar-date';
import { isValidIanaTimezone } from '@/lib/city-run/normalize-event-timezone';

function generateId(): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 15);
  return `c${timestamp}${random}`;
}

export type LeaderCreateRunInput = {
  title: string;
  runDay: string;
  timezone: string;
  meetUpPoint: string;
  meetUpCity?: string | null;
  meetUpState?: string | null;
  description?: string | null;
  totalMiles?: number | string | null;
  pace?: string | null;
};

export async function createCityRunForClubLeader(opts: {
  runClubId: string;
  athleteGeneratedId?: string | null;
  input: LeaderCreateRunInput;
}) {
  const title = opts.input.title.trim();
  const meetUpPoint = opts.input.meetUpPoint.trim();
  const runDay = opts.input.runDay.trim();
  const timezone = opts.input.timezone.trim();
  if (!title || !meetUpPoint || !isDateKey(runDay) || !isValidIanaTimezone(timezone)) {
    throw new Error('title, runDay, canonical timezone, and meetUpPoint are required');
  }

  const club = await prisma.run_clubs.findUnique({
    where: { id: opts.runClubId },
    select: { id: true, slug: true, city: true },
  });
  if (!club) throw new Error('Run club not found');

  const citySlug =
    club.city?.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') ||
    'unknown';
  const athleteGeneratedId = opts.athleteGeneratedId?.trim() || null;
  const id = generateId();
  const slug = await generateUniqueCityRunSlug(title, { date: runDay, clubSlug: club.slug });

  const run = await prisma.city_runs.create({
    data: {
      id,
      slug,
      title,
      runDay,
      timezone,
      meetUpPoint,
      meetUpCity: opts.input.meetUpCity?.trim() || null,
      meetUpState: opts.input.meetUpState?.trim() || null,
      description: opts.input.description?.trim() || null,
      totalMiles: parseRunTotalMiles(opts.input.totalMiles),
      pace: opts.input.pace?.trim() || null,
      runClubId: club.id,
      athleteGeneratedId,
      citySlug,
      regionSlug: inferRegionSlugFromCitySlug(citySlug),
      workflowStatus: 'DEVELOP',
      published: false,
      cityRunType: resolveCityRunType({
        runClubId: club.id,
        runCrewId: null,
        athleteGeneratedId,
      }),
      routePhotos: Prisma.JsonNull,
      updatedAt: new Date(),
    },
    select: {
      id: true,
      slug: true,
      title: true,
      runDay: true,
      workflowStatus: true,
      meetUpPoint: true,
      runClubId: true,
    },
  });

  return run;
}
