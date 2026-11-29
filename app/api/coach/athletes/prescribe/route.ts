export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { TrainingPlanLifecycle, CoachReviewStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import {
  assertCoachClientAthlete,
  requireCoachFromBearer,
} from '@/lib/training/assert-coach-bearer-auth';

function planId(): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 15);
  return `c${timestamp}${random}`;
}

/**
 * POST /api/coach/athletes/prescribe
 * Coach Firebase Bearer — create a draft training_plan stub for a roster athlete.
 * Body: { athleteId, name, totalWeeks?, startDay?, notes? }
 */
export async function POST(request: Request) {
  const auth = await requireCoachFromBearer(request);
  if ('error' in auth) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  let body: {
    athleteId?: string;
    name?: string;
    totalWeeks?: number;
    startDay?: string;
    notes?: string;
    coachPresetId?: string;
  } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 });
  }

  const athleteId = body.athleteId?.trim();
  const name = body.name?.trim();
  if (!athleteId || !name) {
    return NextResponse.json(
      { success: false, error: 'athleteId and name are required' },
      { status: 400 }
    );
  }

  const athlete = await prisma.athlete.findUnique({
    where: { id: athleteId },
    select: { id: true },
  });
  if (!athlete) {
    return NextResponse.json({ success: false, error: 'Athlete not found' }, { status: 404 });
  }

  const allowed = await assertCoachClientAthlete(auth.coach.id, athleteId);
  if (!allowed) {
    return NextResponse.json(
      { success: false, error: 'Athlete is not on your client roster' },
      { status: 403 }
    );
  }

  const coachPresetId = body.coachPresetId?.trim();
  if (coachPresetId) {
    const preset = await prisma.coach_presets.findFirst({
      where: { id: coachPresetId, coachId: auth.coach.id },
      select: { id: true },
    });
    if (!preset) {
      return NextResponse.json({ success: false, error: 'coachPresetId not found' }, { status: 404 });
    }
  }

  const totalWeeks =
    typeof body.totalWeeks === 'number' && body.totalWeeks > 0
      ? Math.min(body.totalWeeks, 52)
      : 8;
  const startDay =
    body.startDay?.trim() || new Date().toISOString().slice(0, 10);
  const startDate = new Date(`${startDay}T12:00:00.000Z`);

  await prisma.training_plans.updateMany({
    where: { athleteId, lifecycleStatus: TrainingPlanLifecycle.ACTIVE },
    data: { lifecycleStatus: TrainingPlanLifecycle.ARCHIVED },
  });

  const id = planId();
  const plan = await prisma.training_plans.create({
    data: {
      id,
      athleteId,
      name,
      startDate,
      startDay,
      totalWeeks,
      lifecycleStatus: TrainingPlanLifecycle.ACTIVE,
      coachReviewStatus: CoachReviewStatus.DRAFT,
      coachPresetId: coachPresetId || null,
      planSchedule: body.notes
        ? [{ weekNumber: 1, days: [{ day: 'Mon', note: body.notes }] }]
        : undefined,
      updatedAt: new Date(),
    },
    select: {
      id: true,
      name: true,
      athleteId: true,
      totalWeeks: true,
      startDay: true,
      coachPresetId: true,
    },
  });

  return NextResponse.json({ success: true, plan }, { status: 201 });
}
