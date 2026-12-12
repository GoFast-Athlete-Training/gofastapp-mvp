export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyPlatformBearer } from '@/lib/coach/platform-coach-lanes';
import { consumeConfirmedLinkChallenge } from '@/lib/coach/platform-link-challenge';
import {
  finishPlatformAthleteLink,
  normalizeEmailForMatch,
} from '@/lib/coach/platform-link-athlete-finish';

/**
 * POST /api/coach/platform/link-athlete
 * MVP1: { athleteId } when Bearer email matches athlete (platform pre-matched at create).
 * Legacy: { linkToken } after OTP + confirm.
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
    let mvpAthleteId: string | undefined;
    try {
      const body = await request.json();
      if (body?.coach && typeof body.coach === 'object') {
        platformCoach = body.coach as CoachSnapshot;
      }
      if (typeof body?.linkToken === 'string' && body.linkToken.trim()) {
        linkToken = body.linkToken.trim();
      }
      if (typeof body?.athleteId === 'string' && body.athleteId.trim()) {
        mvpAthleteId = body.athleteId.trim();
      }
    } catch {
      return NextResponse.json(
        { success: false, error: 'linkToken or athleteId required' },
        { status: 400 }
      );
    }

    const firebaseId = auth.uid;
    const tokenEmail = decoded.email?.trim() || null;

    if (mvpAthleteId && !linkToken) {
      if (!tokenEmail) {
        return NextResponse.json(
          { success: false, error: 'Sign-in email required to link athlete account' },
          { status: 400 }
        );
      }
      const athlete = await prisma.athlete.findUnique({
        where: { id: mvpAthleteId },
        select: { id: true, email: true, firebaseId: true },
      });
      if (!athlete) {
        return NextResponse.json({ success: false, error: 'Athlete not found' }, { status: 404 });
      }
      const uidMatch = athlete.firebaseId === firebaseId;
      const athleteEmail = athlete.email?.trim() ?? '';
      const emailMatch =
        Boolean(tokenEmail && athleteEmail) &&
        normalizeEmailForMatch(athleteEmail) === normalizeEmailForMatch(tokenEmail);
      if (!uidMatch && !emailMatch) {
        return NextResponse.json(
          {
            success: false,
            error:
              'This athlete account does not match your sign-in — use the same login or connect manually',
          },
          { status: 403 }
        );
      }
      const finished = await finishPlatformAthleteLink({
        athleteId: athlete.id,
        firebaseId,
        decoded: decoded as {
          uid: string;
          email?: string | null;
          name?: string;
          displayName?: string;
          picture?: string;
        },
        platformCoach,
        bindFirebase: true,
      });
      if (!finished.ok) {
        return NextResponse.json(
          { success: false, error: finished.error },
          { status: finished.status }
        );
      }
      return NextResponse.json({
        success: true,
        athleteId: finished.athleteId,
        prodCoachId: finished.prodCoachId,
      });
    }

    if (!linkToken) {
      return NextResponse.json(
        { success: false, error: 'linkToken or athleteId required' },
        { status: 400 }
      );
    }

    const consumed = await consumeConfirmedLinkChallenge({
      coachFirebaseUid: auth.uid,
      linkToken,
    });
    if (!consumed.ok) {
      return NextResponse.json({ success: false, error: consumed.error }, { status: consumed.status });
    }

    const finished = await finishPlatformAthleteLink({
      athleteId: consumed.athleteId,
      firebaseId,
      decoded: decoded as {
        uid: string;
        email?: string | null;
        name?: string;
        displayName?: string;
        picture?: string;
      },
      platformCoach,
      bindFirebase: consumed.bindFirebase,
    });
    if (!finished.ok) {
      return NextResponse.json(
        { success: false, error: finished.error },
        { status: finished.status }
      );
    }

    return NextResponse.json({
      success: true,
      athleteId: finished.athleteId,
      prodCoachId: finished.prodCoachId,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('POST /api/coach/platform/link-athlete', err);
    return NextResponse.json({ success: false, error: 'Server error', details: message }, { status: 500 });
  }
}