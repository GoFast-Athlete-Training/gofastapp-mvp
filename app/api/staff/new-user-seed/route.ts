export const dynamic = 'force-dynamic';

import { GOFAST_COMPANY_ID } from '@/lib/goFastCompanyConfig';
import { normalizeGoFastWithMeSlug } from '@/lib/gofast-with-me/gofast-with-me-url-service';
import {
  buildNewUserSeedPatch,
  newUserSeedRaceSelect,
  newUserSeedSelect,
} from '@/lib/new-user-seed/patch';
import {
  proposeAvailableGoFastHandle,
  staffNewUserSeedListWhere,
} from '@/lib/new-user-seed/propose-handle';
import { assertStaffBearerAuth } from '@/lib/training/training-engine-auth';
import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';

async function hydrateSeedRow(athleteId: string) {
  const row = await prisma.athlete.findFirst({
    where: { id: athleteId, ...staffNewUserSeedListWhere },
    select: newUserSeedSelect,
  });
  if (!row) return null;
  const athlete_races = await prisma.athlete_races.findMany({
    where: { athleteId: row.id },
    orderBy: { raceDate: 'asc' },
    select: newUserSeedRaceSelect,
  });
  return { ...row, athlete_races };
}

/** GET — list staff seeds, or ?gofastHandle= / ?athleteId= single row */
export async function GET(request: NextRequest) {
  const authError = await assertStaffBearerAuth(request);
  if (authError) return authError;

  const athleteId = request.nextUrl.searchParams.get('athleteId')?.trim();
  if (athleteId) {
    const row = await hydrateSeedRow(athleteId);
    if (!row) {
      return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, row });
  }

  const handle = normalizeGoFastWithMeSlug(
    request.nextUrl.searchParams.get('gofastHandle') ?? ''
  );

  if (handle) {
    const row = await prisma.athlete.findFirst({
      where: {
        gofastHandle: { equals: handle, mode: 'insensitive' },
        ...staffNewUserSeedListWhere,
      },
      select: newUserSeedSelect,
    });
    if (!row) {
      return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 });
    }
    const athlete_races = await prisma.athlete_races.findMany({
      where: { athleteId: row.id },
      orderBy: { raceDate: 'asc' },
      select: newUserSeedRaceSelect,
    });
    return NextResponse.json({
      success: true,
      row: { ...row, athlete_races },
    });
  }

  const rows = await prisma.athlete.findMany({
    where: staffNewUserSeedListWhere,
    orderBy: { updatedAt: 'desc' },
    take: 100,
    select: newUserSeedSelect,
  });

  return NextResponse.json({ success: true, rows });
}

/** POST — create seeded shell (no firebase/email) */
export async function POST(request: NextRequest) {
  const authError = await assertStaffBearerAuth(request);
  if (authError) return authError;

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 });
  }

  const patch = buildNewUserSeedPatch(body);
  const requestedHandle =
    patch.gofastHandle && typeof patch.gofastHandle === 'string'
      ? patch.gofastHandle
      : normalizeGoFastWithMeSlug(String(body.gofastHandle ?? ''));

  const firstName =
    typeof body.firstName === 'string' ? body.firstName : (patch.firstName as string | undefined);
  const lastName =
    typeof body.lastName === 'string' ? body.lastName : (patch.lastName as string | undefined);

  const handle = await proposeAvailableGoFastHandle({
    gofastHandle: requestedHandle || null,
    firstName,
    lastName,
  });

  if (!handle) {
    return NextResponse.json(
      {
        success: false,
        error: 'Could not allocate handle — provide gofastHandle or first/last name',
      },
      { status: 400 }
    );
  }

  const { gofastHandle: _ignoredHandle, ...patchScalars } = patch;
  const row = await prisma.athlete.create({
    data: {
      companyId: GOFAST_COMPANY_ID,
      gofastHandle: handle,
      firebaseId: null,
      email: null,
      profileDiscoverability: 'PRIVATE',
      profilePublicType: 'STANDARD',
      ...patchScalars,
    } as Prisma.AthleteUncheckedCreateInput,
    select: newUserSeedSelect,
  });

  return NextResponse.json({
    success: true,
    athleteId: row.id,
    row,
  });
}