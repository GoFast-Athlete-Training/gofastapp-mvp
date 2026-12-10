export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { coachDisplayNameFromToken } from '@/lib/coachDisplayNameFromToken';
import {
  platformAthleteLinkPreviewSelect,
  provisionCoachLanesForAthlete,
  verifyPlatformBearer,
} from '@/lib/coach/platform-coach-lanes';

/**
 * POST /api/coach/platform/link-athlete
 * Link existing Prod athlete to coach platform — never creates Athlete rows.
 * Body optional: { athleteId?: string } (must match Bearer firebaseId).
 */
export async function POST(request: Request) {
  try {
    const auth = await verifyPlatformBearer(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }

    const authHeader = request.headers.get('authorization')!;
    const token = authHeader.slice(7);
    const { adminAuth } = await import('@/lib/firebaseAdmin');
    const decoded = await adminAuth.verifyIdToken(token);

    type CoachSnapshot = {
      email?: string | null;
      firstName?: string | null;
      lastName?: string | null;
      photoURL?: string | null;
    };
    let platformCoach: CoachSnapshot | null = null;
    let bodyAthleteId: string | undefined;
    try {
      const body = await request.json();
      if (body?.coach && typeof body.coach === 'object') {
        platformCoach = body.coach as CoachSnapshot;
      }
      if (typeof body?.athleteId === 'string' && body.athleteId.trim()) {
        bodyAthleteId = body.athleteId.trim();
      }
    } catch {
      // body optional
    }

    const firebaseId = auth.uid;
    const tokenEmail = decoded.email?.trim() || null;
    const displayName =
      (decoded as { name?: string }).name ||
      (decoded as { displayName?: string }).displayName ||
      undefined;
    const tokenPicture = (decoded as { picture?: string }).picture || undefined;
    const fromToken = coachDisplayNameFromToken(displayName);

    let athlete: {
      id: string;
      firstName: string | null;
      lastName: string | null;
      email: string | null;
      photoURL: string | null;
    } | null = null;

    if (bodyAthleteId) {
      const byId = await prisma.athlete.findUnique({
        where: { id: bodyAthleteId },
        select: platformAthleteLinkPreviewSelect,
      });
      if (!byId?.firebaseId || byId.firebaseId !== firebaseId) {
        return NextResponse.json(
          {
            success: false,
            error: 'Athlete id does not match this login',
          },
          { status: 403 }
        );
      }
      athlete = byId;
    } else {
      const byFirebase = await prisma.athlete.findUnique({
        where: { firebaseId },
        select: platformAthleteLinkPreviewSelect,
      });
      if (!byFirebase?.firebaseId) {
        athlete = null;
      } else {
        athlete = byFirebase;
      }
    }

    if (!athlete) {
      return NextResponse.json(
        {
          success: false,
          error:
            'No athlete account for this login. Sign up in the GoFast athlete app first, then link here.',
        },
        { status: 404 }
      );
    }

    const email =
      platformCoach?.email?.trim() ||
      tokenEmail ||
      athlete.email;
    const firstName =
      platformCoach?.firstName?.trim() ||
      fromToken.firstName ||
      athlete.firstName;
    const lastName =
      platformCoach?.lastName?.trim() ||
      fromToken.lastName ||
      athlete.lastName;
    const picture =
      platformCoach?.photoURL?.trim() ||
      tokenPicture ||
      athlete.photoURL ||
      undefined;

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
      firebaseId,
      email,
      firstName,
      lastName,
      photoURL: picture ?? null,
    });

    return NextResponse.json({
      success: true,
      athleteId: athlete.id,
      prodCoachId,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('POST /api/coach/platform/link-athlete', err);
    return NextResponse.json({ success: false, error: 'Server error', details: message }, { status: 500 });
  }
}