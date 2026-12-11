import { AthleteCoachRegistrationStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type PublicCoachRegistrationSnapshot = {
  id: string;
  name: string;
  whatYouGet: string | null;
  priceCents: number | null;
  priceDisplay: string | null;
  durationWeeks: number | null;
  forkKind: string;
  slug: string | null;
  coachName: string;
};

function coachDisplayName(row: {
  firstName: string | null;
  lastName: string | null;
}): string {
  const n = [row.firstName, row.lastName].filter(Boolean).join(" ").trim();
  return n || "Coach";
}

export async function loadOpenCoachRegistrationSnapshot(
  registrationId: string,
): Promise<PublicCoachRegistrationSnapshot | null> {
  const row = await prisma.athlete_coach_registrations.findUnique({
    where: { id: registrationId },
    select: {
      id: true,
      name: true,
      whatYouGet: true,
      priceCents: true,
      priceDisplay: true,
      durationWeeks: true,
      forkKind: true,
      slug: true,
      status: true,
      coachAthlete: {
        select: { firstName: true, lastName: true },
      },
    },
  });
  if (!row || row.status !== AthleteCoachRegistrationStatus.OPEN) return null;
  return {
    id: row.id,
    name: row.name,
    whatYouGet: row.whatYouGet,
    priceCents: row.priceCents,
    priceDisplay: row.priceDisplay,
    durationWeeks: row.durationWeeks,
    forkKind: row.forkKind,
    slug: row.slug,
    coachName: coachDisplayName(row.coachAthlete),
  };
}

export async function listOpenCoachRegistrationsForCoach(coachAthleteId: string) {
  return prisma.athlete_coach_registrations.findMany({
    where: {
      coachAthleteId,
      status: AthleteCoachRegistrationStatus.OPEN,
    },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      name: true,
      whatYouGet: true,
      priceCents: true,
      priceDisplay: true,
      durationWeeks: true,
      forkKind: true,
      slug: true,
    },
  });
}
