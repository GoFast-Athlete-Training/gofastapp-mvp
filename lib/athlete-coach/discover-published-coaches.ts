import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import {
  coachPublicLandingUrl,
  coachStorefrontPath,
} from '@/lib/athlete-coach/coach-public-url';

export type DiscoverableCoach = {
  athleteId: string;
  handle: string;
  firstName: string | null;
  lastName: string | null;
  photoURL: string | null;
  city: string | null;
  state: string | null;
  trainingFocus: string | null;
  trainingMethod: string | null;
  specialties: string[];
  companyLine: string | null;
  company: { name: string; logoUrl: string | null; slug: string | null } | null;
  landingPath: string;
  coachPageUrl: string;
  primaryProgramName: string | null;
  primaryOfferingLabel: string | null;
};

const DISCOVER_CAP = 20;

/**
 * Athletes with published coach storefront and at least one active offering.
 * Uses athlete_product_roles COACH when present, else Athlete.isCoach legacy flag.
 */
export async function listPublishedCoachesForDiscovery(
  limit: number = DISCOVER_CAP
): Promise<DiscoverableCoach[]> {
  const take = Math.min(50, Math.max(1, limit));

  const [roleRows, legacyRows] = await Promise.all([
    prisma.athlete_product_roles.findMany({
      where: { role: 'COACH' },
      select: { athleteId: true },
      take: 200,
    }),
    prisma.athlete.findMany({
      where: { isCoach: true },
      select: { id: true },
      take: 200,
    }),
  ]);

  const candidateIds = [
    ...new Set([
      ...roleRows.map((r) => r.athleteId),
      ...legacyRows.map((r) => r.id),
    ]),
  ];

  if (candidateIds.length === 0) return [];

  const athletes = await prisma.athlete.findMany({
    where: {
      id: { in: candidateIds },
      gofastHandle: { not: null },
      athlete_coach_profile: { isPublished: true },
    },
    select: {
      id: true,
      gofastHandle: true,
      firstName: true,
      lastName: true,
      photoURL: true,
      myBestRunPhotoURL: true,
      city: true,
      state: true,
      athlete_coach_profile: {
        select: {
          trainingFocus: true,
          trainingMethod: true,
          companyName: true,
          city: true,
          state: true,
        },
      },
      athlete_company: {
        select: { name: true, slug: true, logoUrl: true },
      },
      athlete_coach_programs: {
        where: { isActive: true },
        orderBy: [{ sortOrder: Prisma.SortOrder.asc }, { createdAt: Prisma.SortOrder.asc }],
        take: 3,
        select: {
          name: true,
          offerings: {
            where: { isActive: true },
            orderBy: [{ sortOrder: Prisma.SortOrder.asc }, { createdAt: Prisma.SortOrder.asc }],
            take: 1,
            select: { name: true, priceDisplay: true },
          },
        },
      },
    },
    take: take * 3,
  });

  const out: DiscoverableCoach[] = [];
  for (const a of athletes) {
    const handle = a.gofastHandle?.trim();
    if (!handle) continue;
    const prog = a.athlete_coach_programs.find((p) => p.offerings.length > 0);
    if (!prog) continue;
    const offering = prog.offerings[0];
    const profile = a.athlete_coach_profile;
    const ac = a.athlete_company;
    const companyName =
      ac?.name?.trim() || profile?.companyName?.trim() || null;
    const trainingFocus = profile?.trainingFocus?.trim() || null;
    const trainingMethod = profile?.trainingMethod?.trim() || null;
    const specialties = [trainingFocus, trainingMethod].filter(
      (s): s is string => Boolean(s)
    );
    out.push({
      athleteId: a.id,
      handle,
      firstName: a.firstName,
      lastName: a.lastName,
      photoURL: a.photoURL?.trim() || a.myBestRunPhotoURL?.trim() || null,
      city: profile?.city ?? a.city,
      state: profile?.state ?? a.state,
      trainingFocus,
      trainingMethod,
      specialties,
      companyLine: companyName,
      company: companyName
        ? {
            name: companyName,
            logoUrl: ac?.logoUrl?.trim() || null,
            slug: ac?.slug?.trim() || null,
          }
        : null,
      landingPath: coachStorefrontPath(handle),
      coachPageUrl: coachPublicLandingUrl(handle),
      primaryProgramName: prog.name?.trim() || null,
      primaryOfferingLabel:
        offering.priceDisplay?.trim() || offering.name?.trim() || null,
    });
    if (out.length >= take) break;
  }

  return out;
}