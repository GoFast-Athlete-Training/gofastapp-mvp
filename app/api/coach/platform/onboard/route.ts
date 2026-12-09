export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { adminAuth } from '@/lib/firebaseAdmin';
import { prisma } from '@/lib/prisma';
import { GOFAST_COMPANY_ID } from '@/lib/goFastCompanyConfig';
import { createAthlete } from '@/lib/domain-athlete';
import { coachDisplayNameFromToken } from '@/lib/coachDisplayNameFromToken';
import { upsertAthleteProductRole } from '@/lib/athlete-product-roles';
import { ensureAthleteCoachProfile } from '@/lib/athlete-coach/athlete-coach-service';

/**
 * POST /api/coach/platform/onboard
 * Coach Platform explicit onboarding — Firebase Bearer only.
 * Ensures Prod Athlete, COACH product role, training Coach row, empty coach profile shell.
 * Does not publish storefront.
 */
export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    let decoded;
    try {
      decoded = await adminAuth.verifyIdToken(authHeader.slice(7));
    } catch {
      return NextResponse.json({ success: false, error: 'Invalid token' }, { status: 401 });
    }

    type CoachSnapshot = {
      email?: string | null;
      firstName?: string | null;
      lastName?: string | null;
      photoURL?: string | null;
    };
    let platformCoach: CoachSnapshot | null = null;
    try {
      const body = await request.json();
      if (body?.coach && typeof body.coach === 'object') {
        platformCoach = body.coach as CoachSnapshot;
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

    let company = await prisma.go_fast_companies.findUnique({
      where: { id: GOFAST_COMPANY_ID },
      select: { id: true },
    });
    if (!company) {
      company = await prisma.go_fast_companies.findFirst({
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
    }
    if (!company) {
      return NextResponse.json(
        { success: false, error: 'No GoFast company configured' },
        { status: 500 }
      );
    }

    let athlete = await prisma.athlete.findUnique({
      where: { firebaseId },
      select: { id: true, firstName: true, lastName: true, email: true, photoURL: true },
    });

    if (!athlete) {
      const created = await createAthlete({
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

    await upsertAthleteProductRole(athlete.id, 'COACH');
    await ensureAthleteCoachProfile(athlete.id);

    const existingProdCoach = await prisma.coach.findUnique({
      where: { firebaseId },
      select: { id: true },
    });

    const coachUpdate: Record<string, unknown> = { companyId: company.id };
    const coachCreate: Record<string, unknown> = {
      firebaseId,
      companyId: company.id,
      email,
      firstName,
      lastName,
      photoURL: picture ?? null,
    };

    if (email) coachUpdate.email = email;
    if (firstName) coachUpdate.firstName = firstName;
    if (lastName) coachUpdate.lastName = lastName;
    if (picture && !existingProdCoach) coachUpdate.photoURL = picture;

    const prodCoach = await prisma.coach.upsert({
      where: { firebaseId },
      create: coachCreate as Parameters<typeof prisma.coach.create>[0]['data'],
      update: coachUpdate,
      select: { id: true },
    });

    return NextResponse.json({
      success: true,
      athleteId: athlete.id,
      prodCoachId: prodCoach.id,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('POST /api/coach/platform/onboard', err);
    return NextResponse.json({ success: false, error: 'Server error', details: message }, { status: 500 });
  }
}