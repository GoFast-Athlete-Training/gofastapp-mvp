import { prisma } from '@/lib/prisma';
import { clampPhotoFocus, clampPhotoZoom } from '@/lib/gofast-with-me/photo-focus';
import { normalizeGoFastWithMePhotoType } from '@/lib/gofast-with-me/photo-type';
import {
  buildGoFastWithMeUrl,
  normalizeGoFastWithMeSlug,
} from '@/lib/gofast-with-me/gofast-with-me-url-service';

export { normalizeGoFastWithMeSlug, buildGoFastWithMeUrl };

export type GoFastWithMeCreatorType = 'person' | 'coach';

export type GoFastWithMeRecord = {
  id: string;
  athleteId: string;
  gofastSlugSnapshot: string;
  slugUsesHandle: boolean;
  welcome: string | null;
  gofastWithMeBio: string | null;
  whatYoullSeeHere: string | null;
  sportFocus: string | null;
  modelFocus: string | null;
  myAchievements: string | null;
  gofastWithMePhotoUrl: string | null;
  gofastWithMePhotoFocusX: number | null;
  gofastWithMePhotoFocusY: number | null;
  gofastWithMePhotoZoom: number | null;
  gofastWithMePhotoType: string | null;
  creatorType: GoFastWithMeCreatorType | null;
  coachSpecialty: string | null;
  instagramDescription: string | null;
  runnerStory: string | null;
  runnerStoryTitle: string | null;
  runnerStoryPhotoUrl: string | null;
};

export type GoFastWithMeIntroInput = {
  welcome?: string | null;
  gofastWithMeBio?: string | null;
  whatYoullSeeHere?: string | null;
  sportFocus?: string | null;
  modelFocus?: string | null;
  myAchievements?: string | null;
  gofastWithMePhotoUrl?: string | null;
  gofastWithMePhotoFocusX?: number | null;
  gofastWithMePhotoFocusY?: number | null;
  gofastWithMePhotoZoom?: number | null;
  gofastWithMePhotoType?: string | null;
  creatorType?: GoFastWithMeCreatorType | string | null;
  coachSpecialty?: string | null;
  instagramDescription?: string | null;
  runnerStory?: string | null;
  runnerStoryTitle?: string | null;
  runnerStoryPhotoUrl?: string | null;
};

function trimOrNull(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function normalizeCreatorType(value: string | null | undefined): GoFastWithMeCreatorType | null {
  const v = trimOrNull(value);
  if (v === 'person' || v === 'coach') return v;
  return null;
}

type GoFastWithMeRow = {
  id: string;
  athleteId: string;
  gofastSlugSnapshot: string;
  slugUsesHandle: boolean;
  welcome: string | null;
  gofastWithMeBio: string | null;
  whatYoullSeeHere: string | null;
  sportFocus: string | null;
  modelFocus: string | null;
  myAchievements: string | null;
  gofastWithMePhotoUrl: string | null;
  gofastWithMePhotoFocusX: number | null;
  gofastWithMePhotoFocusY: number | null;
  gofastWithMePhotoZoom: number | null;
  gofastWithMePhotoType: string | null;
  creatorType: string | null;
  coachSpecialty: string | null;
  instagramDescription: string | null;
  runnerStory: string | null;
  runnerStoryTitle: string | null;
  runnerStoryPhotoUrl: string | null;
};

function toGoFastWithMeRecord(
  row: Omit<GoFastWithMeRow, 'runnerStory' | 'runnerStoryTitle' | 'runnerStoryPhotoUrl'> & {
    runnerStory?: string | null;
    runnerStoryTitle?: string | null;
    runnerStoryPhotoUrl?: string | null;
  }
): GoFastWithMeRecord {
  return {
    ...row,
    runnerStory: row.runnerStory ?? null,
    runnerStoryTitle: row.runnerStoryTitle ?? null,
    runnerStoryPhotoUrl: row.runnerStoryPhotoUrl ?? null,
    creatorType: normalizeCreatorType(row.creatorType),
  };
}

export async function isGoFastWithMeSlugAvailable(
  slug: string,
  excludeAthleteId?: string
): Promise<boolean> {
  const normalized = normalizeGoFastWithMeSlug(slug);
  if (!normalized) return false;

  const taken = await prisma.creator_landing.findUnique({
    where: { gofastSlugSnapshot: normalized },
    select: { athleteId: true },
  });
  if (!taken) return true;
  return excludeAthleteId != null && taken.athleteId === excludeAthleteId;
}

/**
 * Ensure a gofast_with_me row exists for an athlete with a handle.
 * When slugUsesHandle is true, syncs gofastSlugSnapshot from the current handle.
 */
export async function ensureGoFastWithMeForAthlete(
  athleteId: string,
  gofastHandle: string,
  options?: { seedBioFromAthlete?: string | null; seedPhotoFromAthlete?: string | null }
): Promise<GoFastWithMeRecord> {
  const slug = normalizeGoFastWithMeSlug(gofastHandle);
  if (!slug) {
    throw new Error('Invalid handle for GoFast With Me');
  }

  const existingByAthlete = await prisma.creator_landing.findUnique({
    where: { athleteId },
  });

  if (existingByAthlete) {
    const seedPhoto = trimOrNull(options?.seedPhotoFromAthlete ?? undefined);
    if (!existingByAthlete.gofastWithMePhotoUrl && seedPhoto) {
      const updated = await prisma.creator_landing.update({
        where: { athleteId },
        data: { gofastWithMePhotoUrl: seedPhoto, updatedAt: new Date() },
      });
      return toGoFastWithMeRecord(updated);
    }
    if (existingByAthlete.slugUsesHandle && existingByAthlete.gofastSlugSnapshot !== slug) {
      const available = await isGoFastWithMeSlugAvailable(slug, athleteId);
      if (!available) {
        throw new Error('GoFast With Me URL already taken');
      }
      const updated = await prisma.creator_landing.update({
        where: { athleteId },
        data: { gofastSlugSnapshot: slug, updatedAt: new Date() },
      });
      return toGoFastWithMeRecord(updated);
    }
    return toGoFastWithMeRecord(existingByAthlete);
  }

  const available = await isGoFastWithMeSlugAvailable(slug, athleteId);
  if (!available) {
    throw new Error('GoFast With Me URL already taken');
  }

  const seedBio = trimOrNull(options?.seedBioFromAthlete ?? undefined);
  const seedPhoto = trimOrNull(options?.seedPhotoFromAthlete ?? undefined);

  const created = await prisma.creator_landing.create({
    data: {
      athleteId,
      gofastSlugSnapshot: slug,
      slugUsesHandle: true,
      gofastWithMeBio: seedBio,
      gofastWithMePhotoUrl: seedPhoto,
      updatedAt: new Date(),
    },
  });
  return toGoFastWithMeRecord(created);
}

/** @deprecated Public routes resolve Athlete by gofastHandle first; use getGoFastWithMeForAthlete. */
export async function getGoFastWithMeBySlug(slug: string) {
  const normalized = normalizeGoFastWithMeSlug(slug);
  if (!normalized) return null;
  const athlete = await prisma.athlete.findFirst({
    where: { gofastHandle: { equals: normalized, mode: 'insensitive' } },
  });
  if (!athlete) {
    return prisma.creator_landing.findUnique({
      where: { gofastSlugSnapshot: normalized },
      include: { athlete: true },
    });
  }
  const row = await prisma.creator_landing.findUnique({
    where: { athleteId: athlete.id },
  });
  if (!row) return null;
  return { ...row, athlete };
}

/** Resolve athlete from public URL segment: handle → publicSlug → legacy creator_landing slug. */
export async function resolveAthleteByPublicSlug(rawSegment: string) {
  const segment = normalizeGoFastWithMeSlug(rawSegment);
  if (!segment) return null;

  const byHandle = await prisma.athlete.findFirst({
    where: { gofastHandle: { equals: segment, mode: 'insensitive' } },
  });
  if (byHandle) return byHandle;

  const byPublicSlug = await prisma.athlete.findFirst({
    where: { publicSlug: { equals: segment, mode: 'insensitive' } },
  });
  if (byPublicSlug) return byPublicSlug;

  const landing = await prisma.creator_landing.findUnique({
    where: { gofastSlugSnapshot: segment },
    select: { athlete: true },
  });
  return landing?.athlete ?? null;
}

/** @deprecated Use resolveAthleteByPublicSlug */
export async function resolveAthleteByPublicHandle(rawHandle: string) {
  return resolveAthleteByPublicSlug(rawHandle);
}

export async function getGoFastWithMeForAthlete(athleteId: string) {
  return prisma.creator_landing.findUnique({
    where: { athleteId },
  });
}

/** Creator Landing row (alias). */
export const getCreatorLandingForAthlete = getGoFastWithMeForAthlete;

export async function updateGoFastWithMeIntro(
  athleteId: string,
  input: GoFastWithMeIntroInput
) {
  const page = await prisma.creator_landing.findUnique({ where: { athleteId } });
  if (!page) {
    throw new Error('GoFast With Me not found — set your handle first');
  }

  const data: Record<string, unknown> = { updatedAt: new Date() };
  if (input.welcome !== undefined) data.welcome = trimOrNull(input.welcome);
  if (input.gofastWithMeBio !== undefined) {
    data.gofastWithMeBio = trimOrNull(input.gofastWithMeBio);
  }
  if (input.whatYoullSeeHere !== undefined) {
    data.whatYoullSeeHere = trimOrNull(input.whatYoullSeeHere);
  }
  if (input.sportFocus !== undefined) data.sportFocus = trimOrNull(input.sportFocus);
  if (input.modelFocus !== undefined) data.modelFocus = trimOrNull(input.modelFocus);
  if (input.myAchievements !== undefined) {
    data.myAchievements = trimOrNull(input.myAchievements);
  }
  if (input.gofastWithMePhotoUrl !== undefined) {
    data.gofastWithMePhotoUrl = trimOrNull(input.gofastWithMePhotoUrl);
  }
  if (input.gofastWithMePhotoFocusX !== undefined) {
    data.gofastWithMePhotoFocusX =
      input.gofastWithMePhotoFocusX == null
        ? null
        : clampPhotoFocus(input.gofastWithMePhotoFocusX);
  }
  if (input.gofastWithMePhotoFocusY !== undefined) {
    data.gofastWithMePhotoFocusY =
      input.gofastWithMePhotoFocusY == null
        ? null
        : clampPhotoFocus(input.gofastWithMePhotoFocusY);
  }
  if (input.gofastWithMePhotoZoom !== undefined) {
    data.gofastWithMePhotoZoom =
      input.gofastWithMePhotoZoom == null ? null : clampPhotoZoom(input.gofastWithMePhotoZoom);
  }
  if (input.gofastWithMePhotoType !== undefined) {
    data.gofastWithMePhotoType =
      input.gofastWithMePhotoType == null || input.gofastWithMePhotoType === ''
        ? null
        : normalizeGoFastWithMePhotoType(String(input.gofastWithMePhotoType));
  }
  // creatorType / coachSpecialty retired — coach designation lives on athlete_product_roles.COACH.
  if (input.instagramDescription !== undefined) {
    data.instagramDescription = trimOrNull(input.instagramDescription);
  }
  if (input.runnerStory !== undefined) {
    data.runnerStory = trimOrNull(input.runnerStory);
  }
  if (input.runnerStoryTitle !== undefined) {
    data.runnerStoryTitle = trimOrNull(input.runnerStoryTitle);
  }
  if (input.runnerStoryPhotoUrl !== undefined) {
    data.runnerStoryPhotoUrl = trimOrNull(input.runnerStoryPhotoUrl);
  }

  return prisma.creator_landing.update({
    where: { athleteId },
    data,
  });
}

/** Set a custom GoFast With Me URL slug (disables handle sync). */
export async function setGoFastWithMeSlug(athleteId: string, rawSlug: string) {
  const slug = normalizeGoFastWithMeSlug(rawSlug);
  if (!slug) {
    throw new Error('Invalid GoFast With Me URL');
  }

  const page = await prisma.creator_landing.findUnique({ where: { athleteId } });
  if (!page) {
    throw new Error('GoFast With Me not found — set your handle first');
  }

  if (page.gofastSlugSnapshot !== slug) {
    const available = await isGoFastWithMeSlugAvailable(slug, athleteId);
    if (!available) {
      throw new Error('GoFast With Me URL already taken');
    }
  }

  return prisma.creator_landing.update({
    where: { athleteId },
    data: {
      gofastSlugSnapshot: slug,
      slugUsesHandle: false,
      updatedAt: new Date(),
    },
  });
}

/** Re-enable handle-based URL and sync slug from current handle. */
export async function useGoFastHandleForUrl(athleteId: string, gofastHandle: string) {
  const slug = normalizeGoFastWithMeSlug(gofastHandle);
  if (!slug) {
    throw new Error('Invalid handle for GoFast With Me URL');
  }

  const page = await prisma.creator_landing.findUnique({ where: { athleteId } });
  if (!page) {
    throw new Error('GoFast With Me not found — set your handle first');
  }

  if (page.gofastSlugSnapshot !== slug) {
    const available = await isGoFastWithMeSlugAvailable(slug, athleteId);
    if (!available) {
      throw new Error('GoFast With Me URL already taken');
    }
  }

  return prisma.creator_landing.update({
    where: { athleteId },
    data: {
      gofastSlugSnapshot: slug,
      slugUsesHandle: true,
      updatedAt: new Date(),
    },
  });
}
