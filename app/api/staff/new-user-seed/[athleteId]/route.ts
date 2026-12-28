export const dynamic = 'force-dynamic';

import {
  buildNewUserSeedPatch,
  newUserSeedRaceSelect,
  newUserSeedSelect,
} from '@/lib/new-user-seed/patch';
import { assertStaffBearerAuth } from '@/lib/training/training-engine-auth';
import { prisma } from '@/lib/prisma';
import { NextRequest, NextResponse } from 'next/server';

type Params = { params: Promise<{ athleteId: string }> };

/** GET — desk hydrate */
export async function GET(_request: NextRequest, context: Params) {
  const authError = await assertStaffBearerAuth(_request);
  if (authError) return authError;

  const { athleteId } = await context.params;
  const row = await prisma.athlete.findUnique({
    where: { id: athleteId },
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

/** PATCH — scalar seed fields */
export async function PATCH(request: NextRequest, context: Params) {
  const authError = await assertStaffBearerAuth(request);
  if (authError) return authError;

  const { athleteId } = await context.params;
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 });
  }

  const existing = await prisma.athlete.findUnique({
    where: { id: athleteId },
    select: { id: true, gofastHandle: true },
  });
  if (!existing) {
    return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 });
  }

  const data = buildNewUserSeedPatch(body);
  if (Object.keys(data).length === 0) {
    return NextResponse.json({ success: false, error: 'No valid fields' }, { status: 400 });
  }

  if (
    data.gofastHandle &&
    typeof data.gofastHandle === 'string' &&
    data.gofastHandle !== existing.gofastHandle
  ) {
    const taken = await prisma.athlete.findFirst({
      where: {
        gofastHandle: { equals: data.gofastHandle, mode: 'insensitive' },
        NOT: { id: athleteId },
      },
      select: { id: true },
    });
    if (taken) {
      return NextResponse.json({ success: false, error: 'Handle taken' }, { status: 409 });
    }
  }

  const row = await prisma.athlete.update({
    where: { id: athleteId },
    data: { ...data, updatedAt: new Date() },
    select: newUserSeedSelect,
  });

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