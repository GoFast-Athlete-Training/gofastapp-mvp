export const dynamic = 'force-dynamic';

import { GOFAST_COMPANY_ID } from '@/lib/goFastCompanyConfig';
import { normalizeGoFastWithMeSlug } from '@/lib/gofast-with-me/gofast-with-me-url-service';
import {
  buildRecruitmentAthletePatch,
  recruitmentAthleteRaceSelect,
  recruitmentAthleteSelect,
} from '@/lib/recruitment-athlete/patch';
import { assertStaffBearerAuth } from '@/lib/training/training-engine-auth';
import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';

/** GET — list recruitment shells (no firebase) or ?gofastHandle= single row */
export async function GET(request: NextRequest) {
  const authError = await assertStaffBearerAuth(request);
  if (authError) return authError;

  const handle = normalizeGoFastWithMeSlug(
    request.nextUrl.searchParams.get('gofastHandle') ?? ''
  );

  if (handle) {
    const row = await prisma.athlete.findFirst({
      where: { gofastHandle: { equals: handle, mode: 'insensitive' } },
      select: recruitmentAthleteSelect,
    });
    if (!row) {
      return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 });
    }
    const athlete_races = await prisma.athlete_races.findMany({
      where: { athleteId: row.id },
      orderBy: { raceDate: 'asc' },
      select: recruitmentAthleteRaceSelect,
    });
    return NextResponse.json({
      success: true,
      row: { ...row, athlete_races },
    });
  }

  const rows = await prisma.athlete.findMany({
    where: { firebaseId: null },
    orderBy: { updatedAt: 'desc' },
    take: 100,
    select: recruitmentAthleteSelect,
  });

  return NextResponse.json({ success: true, rows });
}

/** POST — create recruitment shell (no firebase/email) */
export async function POST(request: NextRequest) {
  const authError = await assertStaffBearerAuth(request);
  if (authError) return authError;

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 });
  }

  const patch = buildRecruitmentAthletePatch(body);
  const handle =
    patch.gofastHandle && typeof patch.gofastHandle === 'string'
      ? patch.gofastHandle
      : normalizeGoFastWithMeSlug(String(body.gofastHandle ?? ''));

  if (!handle) {
    return NextResponse.json({ success: false, error: 'gofastHandle is required' }, { status: 400 });
  }

  const taken = await prisma.athlete.findFirst({
    where: { gofastHandle: { equals: handle, mode: 'insensitive' } },
    select: { id: true },
  });
  if (taken) {
    return NextResponse.json({ success: false, error: 'Handle taken' }, { status: 409 });
  }

  const { gofastHandle: _ignoredHandle, ...patchScalars } = patch;
  const row = await prisma.athlete.create({
    data: {
      companyId: GOFAST_COMPANY_ID,
      gofastHandle: handle,
      firebaseId: null,
      email: null,
      profileDiscoverability: 'PRIVATE',
      isGoFastWithMe: false,
      ...patchScalars,
    } as Prisma.AthleteUncheckedCreateInput,
    select: recruitmentAthleteSelect,
  });

  return NextResponse.json({
    success: true,
    athleteId: row.id,
    row,
  });
}