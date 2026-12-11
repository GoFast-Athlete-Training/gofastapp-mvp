export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { adminAuth } from '@/lib/firebaseAdmin';
import { prisma } from '@/lib/prisma';
import { createAthlete } from '@/lib/domain-athlete';
import { coachDisplayNameFromToken } from '@/lib/coachDisplayNameFromToken';
import {
  provisionCoachLanesForAthlete,
  resolveGofastCompanyForCoachLanes,
  verifyPlatformBearer,
} from '@/lib/coach/platform-coach-lanes';

/**
 * POST /api/coach/platform/onboard
 * Coach Platform explicit onboarding — Firebase Bearer only.
 * Ensures Prod Athlete, COACH product role, training Coach row, empty coach profile shell.
 * Does not publish storefront.
 */
export async function POST(request: Request) {
  try {
    const auth = await verifyPlatformBearer(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }

    const authHeader = request.headers.get('authorization')!;
    const decoded = await adminAuth.verifyIdToken(authHeader.slice(7));

    type CoachSnapshot = {
      email?: string | null;
      firstName?: string | null;
      lastName?: string | null;
      photoURL?: string | null;
    };
    let platformCoach: CoachSnapshot | null = null;
    let platformCoachId: string | undefined;
    try {
      const body = await request.json();
      if (body?.coach && typeof body.coach === 'object') {
        platformCoach = body.coach as CoachSnapshot;
      }
      if (typeof body?.platformCoachId === 'string' && body.platformCoachId.trim()) {
        platformCoachId = body.platformCoachId.trim();
      }
    } catch {
      // body optional
    }

    const firebaseId = decoded.uid;
    const tokenEmail = decoded.email?.trim() || null;
    const displayName =
      (decoded as { name?: string }).name ||
      (decoded as { displayName?: string }).displayName ||
      undefined;
    const tokenPicture = (decoded as { picture?: string }).picture || undefined;
    const fromToken = coachDisplayNameFromToken(displayName);

    const email =
      platformCoach?.email?.trim() ||
      tokenEmail ||
      null;
    const firstName =
      platformCoach?.firstName?.trim() ||
      fromToken.firstName ||
      null;
    const lastName =
      platformCoach?.lastName?.trim() ||
      fromToken.lastName ||
      null;
    const picture =
      platformCoach?.photoURL?.trim() ||
      tokenPicture ||
      undefined;

    const company = await resolveGofastCompanyForCoachLanes();
    if (!company) {
      return NextResponse.json(
        { success: false, error: 'No GoFast company configured' },
        { status: 500 }
      );
    }

    if (email) {
      const emailMatches = await prisma.athlete.findMany({
        where: { email: { equals: email, mode: 'insensitive' } },
        select: { id: true },
        take: 2,
      });
      if (emailMatches.length > 1) {
        return NextResponse.json(
          { success: false, error: 'ambiguous_email' },
          { status: 409 }
        );
      }
      if (emailMatches.length === 1) {
        const existingId = emailMatches[0].id;
        if (!platformCoachId || existingId !== platformCoachId) {
          return NextResponse.json(
            {
              success: false,
              error: 'athlete_exists_for_email',
              athleteId: existingId,
            },
            { status: 409 }
          );
        }
      }
    }

    let athlete = await prisma.athlete.findUnique({
      where: { firebaseId },
      select: { id: true, firstName: true, lastName: true, email: true, photoURL: true },
    });

    if (!athlete && platformCoachId) {
      athlete = await prisma.athlete.findUnique({
        where: { id: platformCoachId },
        select: { id: true, firstName: true, lastName: true, email: true, photoURL: true },
      });
    }

    if (!athlete) {
      if (!platformCoachId) {
        return NextResponse.json(
          { success: false, error: 'platformCoachId required to seed athlete' },
          { status: 400 }
        );
      }
      const idTaken = await prisma.athlete.findUnique({
        where: { id: platformCoachId },
        select: { id: true },
      });
      if (idTaken) {
        return NextResponse.json(
          { success: false, error: 'platformCoachId already used on prod' },
          { status: 409 }
        );
      }
      const created = await createAthlete({
        id: platformCoachId,
        firebaseId,
        email: email ?? undefined,
        firstName: firstName ?? undefined,
        lastName: lastName ?? undefined,
        companyId: company.id,
      });
      athlete = await prisma.athlete.findUnique({
        where: { id: created.id },
        select: { id: true, firstName: true, lastName: true, email: true, photoURL: true },
      });
    } else {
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
    }

    if (!athlete) {
      return NextResponse.json({ success: false, error: 'Could not resolve athlete' }, { status: 500 });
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
    console.error('POST /api/coach/platform/onboard', err);
    return NextResponse.json({ success: false, error: 'Server error', details: message }, { status: 500 });
  }
}