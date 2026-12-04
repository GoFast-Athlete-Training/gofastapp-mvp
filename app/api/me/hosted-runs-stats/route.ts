export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { requireAthleteFromBearer } from '@/lib/training/require-athlete';
import { prisma } from '@/lib/prisma';
import { hostedRunCountToStars } from '@/lib/host-run-rsvp';
import { addCalendarDays, dateKeyFromDate } from '@/lib/calendar-date';
import { isCityRunPast } from '@/lib/city-run-clock';

/**
 * GET /api/me/hosted-runs-stats
 * Count of completed hosted runs (INDIVIDUAL + host checked in) and star tier.
 */
export async function GET(request: Request) {
  const auth = await requireAthleteFromBearer(request);
  if ('error' in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { athlete } = auth;

  try {
    const candidates = await prisma.city_runs.findMany({
      where: {
        athleteGeneratedId: athlete.id,
        cityRunType: 'INDIVIDUAL',
        runDay: { lt: addCalendarDays(dateKeyFromDate(new Date()), 2) },
        city_run_checkins: {
          some: { athleteId: athlete.id },
        },
      },
      select: {
        runDay: true,
        timezone: true,
        startTimeHour: true,
        startTimeMinute: true,
        startTimePeriod: true,
      },
    });
    const completedCount = candidates.filter(
      (run) =>
        run.timezone &&
        isCityRunPast({
          runDay: run.runDay,
          timezone: run.timezone,
          startTimeHour: run.startTimeHour,
          startTimeMinute: run.startTimeMinute,
          startTimePeriod: run.startTimePeriod,
        })
    ).length;

    const stars = hostedRunCountToStars(completedCount);

    return NextResponse.json({
      success: true,
      completedHostedRuns: completedCount,
      stars,
    });
  } catch (err) {
    console.error('GET /api/me/hosted-runs-stats:', err);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}
