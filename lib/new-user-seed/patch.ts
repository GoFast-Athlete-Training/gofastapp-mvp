import type { Prisma, ProfileDiscoverability } from '@prisma/client';
import { resolveProfilePublicTypeFromIntake } from '@/lib/athlete-profile/public-profile-type';
import { normalizeGoFastWithMeSlug } from '@/lib/gofast-with-me/gofast-with-me-url-service';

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

const BOOL = (v: unknown): boolean | undefined => {
  if (v === undefined) return undefined;
  return Boolean(v);
};

function discoverability(v: unknown): ProfileDiscoverability | undefined {
  if (v === undefined) return undefined;
  const s = String(v).trim().toUpperCase();
  if (s === 'PUBLIC') return 'PUBLIC';
  if (s === 'PRIVATE') return 'PRIVATE';
  return undefined;
}

/** Staff new-user-seed PATCH — Prod Athlete scalars only (no firebase/email). */
export function buildNewUserSeedPatch(
  body: Record<string, unknown>
): Prisma.AthleteUpdateInput {
  const data: Prisma.AthleteUpdateInput = {};

  const strFields = [
    'firstName',
    'lastName',
    'photoURL',
    'myBestRunPhotoURL',
    'coverPhotoUrl',
    'city',
    'state',
    'primarySport',
    'aboutMe',
    'bio',
    'tagline',
    'whyIRun',
    'instagramUsername',
    'instagram',
    'stravaProfileUrl',
    'trainingFor',
    'longestRaceCompleted',
    'athleticAccomplishments',
    'audiencePositioning',
    'managementCompany',
    'commercialContactName',
    'commercialContactEmail',
    'brandPositioning',
    'expressedPositioning',
    'expressedValues',
    'marketValuePositioning',
  ] as const;

  for (const key of strFields) {
    if (body[key] !== undefined) {
      (data as Record<string, unknown>)[key] = TRIM_NULL(body[key]);
    }
  }

  if (body.heroPhotoUrl !== undefined && body.myBestRunPhotoURL === undefined) {
    data.myBestRunPhotoURL = TRIM_NULL(body.heroPhotoUrl);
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
    'stravaFollowers',
    'weeklyMileage',
    'avgWeeklyMilesSnapshot',
  ] as const;

  for (const key of intFields) {
    if (body[key] !== undefined) {
      (data as Record<string, unknown>)[key] = INT_NULL(body[key]);
    }
  }

  if (body.gofastHandle !== undefined) {
    const handle = normalizeGoFastWithMeSlug(String(body.gofastHandle));
    if (handle) data.gofastHandle = handle;
  }
  const intakeType = resolveProfilePublicTypeFromIntake(body);
  if (intakeType.profilePublicType) {
    data.profilePublicType = intakeType.profilePublicType;
  }
  if (body.openToPartnerships !== undefined) {
    data.openToPartnerships = body.openToPartnerships === null ? null : BOOL(body.openToPartnerships);
  }
  const disc = discoverability(body.profileDiscoverability);
  if (disc) data.profileDiscoverability = disc;

  if (body.aboutMe !== undefined && body.bio === undefined) {
    data.bio = TRIM_NULL(body.aboutMe);
  }

  if (body.avgWeeklyMilesSnapshot !== undefined && typeof body.avgWeeklyMilesSnapshot === 'number') {
    data.avgWeeklyMilesSnapshot = body.avgWeeklyMilesSnapshot;
  } else if (body.avgWeeklyMilesSnapshot !== undefined && body.avgWeeklyMilesSnapshot !== null && body.avgWeeklyMilesSnapshot !== '') {
    const n = Number(body.avgWeeklyMilesSnapshot);
    if (Number.isFinite(n)) data.avgWeeklyMilesSnapshot = n;
  }

  return data;
}

export const newUserSeedSelect = {
  id: true,
  firebaseId: true,
  email: true,
  gofastHandle: true,
  firstName: true,
  lastName: true,
  photoURL: true,
  myBestRunPhotoURL: true,
  coverPhotoUrl: true,
  city: true,
  state: true,
  primarySport: true,
  aboutMe: true,
  bio: true,
  tagline: true,
  whyIRun: true,
  profilePublicType: true,
  profileDiscoverability: true,
  instagramUsername: true,
  instagram: true,
  instagramFollowers: true,
  audiencePositioning: true,
  brandPositioning: true,
  expressedPositioning: true,
  expressedValues: true,
  marketValuePositioning: true,
  managementCompany: true,
  commercialContactName: true,
  commercialContactEmail: true,
  openToPartnerships: true,
  updatedAt: true,
} as const;

export const newUserSeedRaceSelect = {
  id: true,
  raceRegistryId: true,
  name: true,
  raceDate: true,
  raceDay: true,
  distanceLabel: true,
  distanceMeters: true,
  city: true,
  state: true,
  slug: true,
  logoUrl: true,
  goalName: true,
  goalDistance: true,
  goalTime: true,
  isPrimaryRace: true,
} as const;