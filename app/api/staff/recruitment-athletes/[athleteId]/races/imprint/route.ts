export const dynamic = 'force-dynamic';

import { imprintRecruitmentAthleteRace } from '@/lib/recruitment-athlete/imprint-race';
import { recruitmentAthleteRaceSelect } from '@/lib/recruitment-athlete/patch';
import { assertStaffBearerAuth } from '@/lib/training/training-engine-auth';
import { prisma } from '@/lib/prisma';
import { NextRequest, NextResponse } from 'next/server';

type Params = { params: Promise<{ athleteId: string }> };

/** POST — race_registry imprint → athlete_races */
export async function POST(request: NextRequest, context: Params) {
  const authError = await assertStaffBearerAuth(request);
  if (authError) return authError;

  const { athleteId } = await context.params;
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 });
  }

  const result = await imprintRecruitmentAthleteRace({
    athleteId,
    raceRegistryId: typeof body.raceRegistryId === 'string' ? body.raceRegistryId : undefined,
    raceSlug: typeof body.raceSlug === 'string' ? body.raceSlug : undefined,
    goalName: typeof body.goalName === 'string' ? body.goalName : undefined,
    goalDistance: typeof body.goalDistance === 'string' ? body.goalDistance : undefined,
    goalTime: typeof body.goalTime === 'string' ? body.goalTime : undefined,
    isPrimaryRace:
      body.isPrimaryRace === true || body.isPrimaryRace === 'true' || body.isPrimaryRace === '1',
  });

  if ('error' in result) {
    return NextResponse.json({ success: false, error: result.error }, { status: result.status });
  }

  const race = await prisma.athlete_races.findUnique({
    where: { id: result.race.id },
    select: recruitmentAthleteRaceSelect,
  });

  return NextResponse.json({ success: true, race });
}