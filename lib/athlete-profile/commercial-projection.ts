import { prisma } from '@/lib/prisma';
import { athleteOwnerCommercialSelect } from '@/lib/athlete-profile/selects';

export async function commercialProfileForAthlete(athleteId: string) {
  const athlete = await prisma.athlete.findUnique({
    where: { id: athleteId },
    select: {
      ...athleteOwnerCommercialSelect,
      commercialProfilePublished: true,
    },
  });

  if (!athlete?.commercialProfilePublished) return null;

  return {
    demographics: {
      ageRange: athlete.ageRange,
      gender: athlete.gender,
      geographicMarket: athlete.geographicMarket,
      occupation: athlete.occupation,
      birthday: athlete.birthday?.toISOString() ?? null,
    },
    reach: {
      instagramFollowers: athlete.instagramFollowers,
      instagramEngagementRate: athlete.instagramEngagementRate,
      instagramAverageReach: athlete.instagramAverageReach,
    },
    audience: {
      audienceAgeDistribution: athlete.audienceAgeDistribution,
      audienceGenderDistribution: athlete.audienceGenderDistribution,
      audienceGeography: athlete.audienceGeography,
      audienceInterests: athlete.audienceInterests,
      audiencePositioning: athlete.audiencePositioning,
    },
    validatedPositioning: athlete.validatedPositioning,
    representation: {
      openToPartnerships: athlete.openToPartnerships,
      managementCompany: athlete.managementCompany,
      commercialContactName: athlete.commercialContactName,
      commercialContactEmail: athlete.commercialContactEmail,
    },
  };
}