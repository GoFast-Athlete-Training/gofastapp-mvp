import type { Prisma, ProfileDiscoverability } from '@prisma/client';
import {
  parseProfilePublicType,
  resolveProfilePublicTypeFromIntake,
} from '@/lib/athlete-profile/public-profile-type';

const TRIM_NULL = (v: unknown): string | null | undefined => {
  if (v === undefined) return undefined;
  if (v === null) return null;
  const t = String(v).trim();
  return t || null;
};

const INT_NULL = (v: unknown): number | null | undefined => {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
};

const FLOAT_NULL = (v: unknown): number | null | undefined => {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const BOOL = (v: unknown): boolean | undefined => {
  if (v === undefined) return undefined;
  return Boolean(v);
};

/** Build Prisma update data from PATCH /api/me/profile body */
export function buildOwnerProfilePatch(body: Record<string, unknown>): Prisma.AthleteUpdateInput {
  const data: Prisma.AthleteUpdateInput = {};

  const strFields = [
    'tagline',
    'aboutMe',
    'whyIRun',
    'coverPhotoUrl',
    'dailyTrainingShoes',
    'speedTrainingShoes',
    'racingShoes',
    'runningWatch',
    'runningApparel',
    'gels',
    'hydration',
    'nutrition',
    'recoveryGear',
    'favoritePreRaceMeal',
    'favoritePostRunFood',
    'favoritePlaceToRun',
    'dreamRace',
    'longestRaceCompleted',
    'athleticAccomplishments',
    'ageRange',
    'geographicMarket',
    'occupation',
    'audiencePositioning',
    'validatedPositioning',
    'expressedPositioning',
    'expressedValues',
    'brandPositioning',
    'marketValuePositioning',
    'suggestedPositioning',
    'managementCompany',
    'commercialContactName',
    'commercialContactEmail',
  ] as const;

  for (const key of strFields) {
    if (body[key] !== undefined) {
      (data as Record<string, unknown>)[key] = TRIM_NULL(body[key]);
    }
  }

  const intFields = [
    'halfMarathonsCompleted',
    'marathonsCompleted',
    'ultrasCompleted',
    'bostonMarathonsCompleted',
    'yearsRunning',
    'milePR',
    'fiveKPR',
    'tenKPR',
    'halfMarathonPR',
    'marathonPR',
    'instagramFollowers',
    'instagramAverageReach',
  ] as const;

  for (const key of intFields) {
    if (body[key] !== undefined) {
      (data as Record<string, unknown>)[key] = INT_NULL(body[key]);
    }
  }

  if (body.instagramEngagementRate !== undefined) {
    data.instagramEngagementRate = FLOAT_NULL(body.instagramEngagementRate);
  }

  const jsonFields = [
    'audienceAgeDistribution',
    'audienceGenderDistribution',
    'audienceGeography',
    'audienceInterests',
  ] as const;

  for (const key of jsonFields) {
    if (body[key] !== undefined) {
      (data as Record<string, unknown>)[key] = body[key];
    }
  }

  const intakeType = resolveProfilePublicTypeFromIntake(body);
  if (intakeType.profilePublicType) {
    data.profilePublicType = intakeType.profilePublicType;
  } else {
    const onlyType = parseProfilePublicType(body.profilePublicType);
    if (onlyType) data.profilePublicType = onlyType;
  }
  if (body.profileDiscoverability !== undefined) {
    const v = String(body.profileDiscoverability).trim().toUpperCase();
    if (v === 'PUBLIC' || v === 'PRIVATE') {
      data.profileDiscoverability = v as ProfileDiscoverability;
    }
  }
  if (body.openToPartnerships !== undefined) {
    data.openToPartnerships = body.openToPartnerships === null ? null : BOOL(body.openToPartnerships);
  }
  if (body.commercialProfilePublished !== undefined) {
    data.commercialProfilePublished = BOOL(body.commercialProfilePublished) ?? false;
  }

  if (body.aboutMe !== undefined && body.bio === undefined) {
    data.bio = TRIM_NULL(body.aboutMe);
  }

  return data;
}