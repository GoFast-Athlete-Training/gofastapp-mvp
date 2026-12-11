import { prisma } from '@/lib/prisma';
import { coachDisplayNameFromToken } from '@/lib/coachDisplayNameFromToken';
import { provisionCoachLanesForAthlete } from '@/lib/coach/platform-coach-lanes';

type CoachSnapshot = {
  email?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  photoURL?: string | null;
};

type DecodedToken = {
  uid: string;
  email?: string | null;
  name?: string;
  displayName?: string;
  picture?: string;
};

export async function finishPlatformAthleteLink(input: {
  athleteId: string;
  firebaseId: string;
  decoded: DecodedToken;
  platformCoach: CoachSnapshot | null;
  bindFirebase: boolean;
}): Promise<
  | { ok: true; athleteId: string; prodCoachId: string }
  | { ok: false; status: number; error: string }
> {
  const displayName =
    input.decoded.displayName || input.decoded.name || undefined;
  const tokenPicture = input.decoded.picture || undefined;
  const fromToken = coachDisplayNameFromToken(displayName);
  const tokenEmail = input.decoded.email?.trim() || null;

  if (input.bindFirebase) {
    const owner = await prisma.athlete.findUnique({
      where: { firebaseId: input.firebaseId },
      select: { id: true },
    });
    if (owner && owner.id !== input.athleteId) {
      return {
        ok: false,
        status: 409,
        error: 'This login is already tied to a different athlete account',
      };
    }
    await prisma.athlete.update({
      where: { id: input.athleteId },
      data: { firebaseId: input.firebaseId },
    });
  }

  const athlete = await prisma.athlete.findUnique({
    where: { id: input.athleteId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      photoURL: true,
    },
  });
  if (!athlete) {
    return { ok: false, status: 404, error: 'Athlete not found' };
  }

  const email =
    input.platformCoach?.email?.trim() || tokenEmail || athlete.email;
  const firstName =
    input.platformCoach?.firstName?.trim() || fromToken.firstName || athlete.firstName;
  const lastName =
    input.platformCoach?.lastName?.trim() || fromToken.lastName || athlete.lastName;
  const picture =
    input.platformCoach?.photoURL?.trim() || tokenPicture || athlete.photoURL || undefined;

  const shellPatch: Record<string, string> = {};
  if (email) shellPatch.email = email;
  if (firstName) shellPatch.firstName = firstName;
  if (lastName) shellPatch.lastName = lastName;
  if (picture) shellPatch.photoURL = picture;
  if (Object.keys(shellPatch).length > 0) {
    await prisma.athlete.update({
      where: { id: athlete.id },
      data: shellPatch,
    });
  }

  const { prodCoachId } = await provisionCoachLanesForAthlete({
    athleteId: athlete.id,
    firebaseId: input.firebaseId,
    email,
    firstName,
    lastName,
    photoURL: picture ?? null,
  });

  return { ok: true, athleteId: athlete.id, prodCoachId };
}

export function normalizeEmailForMatch(email: string): string {
  return email.trim().toLowerCase();
}