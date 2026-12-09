import { athleteHasCoachDesignation } from '@/lib/coach-athlete-designation';
import { coachPublicLandingUrl } from '@/lib/athlete-coach/coach-public-url';
import { prisma } from '@/lib/prisma';

export type CoachStorefrontTeaser = {
  coachPageUrl: string;
  programCount: number;
  primaryProgramName: string | null;
  primaryOfferingLabel: string | null;
};

/** Published storefront with at least one active program that has an active offering. */
export async function coachStorefrontAvailable(
  athleteId: string,
  gofastHandle: string | null | undefined
): Promise<CoachStorefrontTeaser | null> {
  const handle = gofastHandle?.trim();
  if (!handle) return null;

  const designated = await athleteHasCoachDesignation(athleteId);
  if (!designated) return null;

  const profile = await prisma.athlete_coach_profiles.findUnique({
    where: { athleteId },
    select: { isPublished: true },
  });
  if (!profile?.isPublished) return null;

  const programs = await prisma.athlete_coach_programs.findMany({
    where: { athleteId, isActive: true },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    select: {
      name: true,
      offerings: {
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        take: 1,
        select: { name: true, priceDisplay: true },
      },
    },
    take: 12,
  });

  const withOfferings = programs.filter((p) => p.offerings.length > 0);
  if (withOfferings.length === 0) return null;

  const first = withOfferings[0];
  const offering = first.offerings[0];

  return {
    coachPageUrl: coachPublicLandingUrl(handle),
    programCount: withOfferings.length,
    primaryProgramName: first.name?.trim() || null,
    primaryOfferingLabel:
      offering.priceDisplay?.trim() || offering.name?.trim() || null,
  };
}

export async function athleteHasPublishedCoachStorefront(athleteId: string): Promise<boolean> {
  const athlete = await prisma.athlete.findUnique({
    where: { id: athleteId },
    select: { gofastHandle: true },
  });
  if (!athlete) return false;
  const teaser = await coachStorefrontAvailable(athleteId, athlete.gofastHandle);
  return teaser !== null;
}