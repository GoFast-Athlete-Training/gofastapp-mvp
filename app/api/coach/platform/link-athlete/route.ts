export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { coachDisplayNameFromToken } from '@/lib/coachDisplayNameFromToken';
import { provisionCoachLanesForAthlete, verifyPlatformBearer } from '@/lib/coach/platform-coach-lanes';
import { consumeConfirmedLinkChallenge } from '@/lib/coach/platform-link-challenge';

/**
 * POST /api/coach/platform/link-athlete
 * Requires confirmed linkToken from OTP + confirm flow (or fast-path preview + confirm).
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
    let linkToken: string | undefined;
    try {
      const body = await request.json();
      if (body?.coach && typeof body.coach === 'object') {
        platformCoach = body.coach as CoachSnapshot;
      }
      if (typeof body?.linkToken === 'string' && body.linkToken.trim()) {
        linkToken = body.linkToken.trim();
      }
    } catch {
      return NextResponse.json({ success: false, error: 'linkToken required' }, { status: 400 });
    }

    if (!linkToken) {
      return NextResponse.json({ success: false, error: 'linkToken required' }, { status: 400 });
    }

    const consumed = await consumeConfirmedLinkChallenge({
      coachFirebaseUid: auth.uid,
      linkToken,
    });
    if (!consumed.ok) {
      return NextResponse.json({ success: false, error: consumed.error }, { status: consumed.status });
    }

    const firebaseId = auth.uid;
    const tokenEmail = decoded.email?.trim() || null;
    const displayName =
      (decoded as { name?: string }).name ||
      (decoded as { displayName?: string }).displayName ||
      undefined;
    const tokenPicture = (decoded as { picture?: string }).picture || undefined;
    const fromToken = coachDisplayNameFromToken(displayName);

    if (consumed.bindFirebase) {
      const owner = await prisma.athlete.findUnique({
        where: { firebaseId },
        select: { id: true },
      });
      if (owner && owner.id !== consumed.athleteId) {
        return NextResponse.json(
          {
            success: false,
            error: 'This login is already tied to a different athlete account',
          },
          { status: 409 }
        );
      }
      await prisma.athlete.update({
        where: { id: consumed.athleteId },
        data: { firebaseId },
      });
    }

    const athlete = await prisma.athlete.findUnique({
      where: { id: consumed.athleteId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        photoURL: true,
      },
    });
    if (!athlete) {
      return NextResponse.json({ success: false, error: 'Athlete not found' }, { status: 404 });
    }

    const email =
      platformCoach?.email?.trim() || tokenEmail || athlete.email;
    const firstName =
      platformCoach?.firstName?.trim() || fromToken.firstName || athlete.firstName;
    const lastName =
      platformCoach?.lastName?.trim() || fromToken.lastName || athlete.lastName;
    const picture =
      platformCoach?.photoURL?.trim() || tokenPicture || athlete.photoURL || undefined;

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