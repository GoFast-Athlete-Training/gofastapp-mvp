export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { leaderAuthFailureResponse, requireRunClubLeader } from '@/lib/run-club-leader-auth';
import { prisma } from '@/lib/prisma';
import {
  COMPLETED_RUN_FEED_DAYS,
  completedRunFeedWindowStart,
  formatCompletedRunFeedItem,
} from '@/lib/runclub/completed-run-feed';
import { createCityRunForClubLeader } from '@/lib/club-manager-create-run';
import { addCalendarDays, dateKeyFromDate } from '@/lib/calendar-date';

/**
 * GET /api/runclub/[slug]/leader/runs
 * Upcoming and recent city runs for leader management (incl. post-run publish).
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const auth = await requireRunClubLeader(request, { slug });
    if ('error' in auth) {
      return leaderAuthFailureResponse(auth);
    }

    const now = new Date();
    const todayFloor = addCalendarDays(dateKeyFromDate(now), -1);
    const windowStart = completedRunFeedWindowStart(now);

    const [upcoming, completed] = await Promise.all([
      prisma.city_runs.findMany({
        where: { runClubId: auth.club.id, runDay: { gte: todayFloor } },
        orderBy: { runDay: 'asc' },
        take: 30,
        include: {
          city_run_rsvps: {
            where: { status: 'going' },
            include: {
              Athlete: {
                select: { id: true, firstName: true, lastName: true, email: true },
              },
            },
          },
        },
      }),
      prisma.city_runs.findMany({
        where: {
          runClubId: auth.club.id,
          runDay: { lt: addCalendarDays(dateKeyFromDate(now), 2), gte: windowStart },
        },
        orderBy: { runDay: 'desc' },
        take: 30,
        select: {
          id: true,
          slug: true,
          title: true,
          runDay: true,
          workflowStatus: true,
          meetUpPoint: true,
          postRunNote: true,
          postRunPhotoUrl: true,
          postRunPublished: true,
          postRunPublishedAt: true,
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      completedWindowDays: COMPLETED_RUN_FEED_DAYS,
      upcoming: upcoming.map((run) => ({
        id: run.id,
        slug: run.slug,
        title: run.title,
        runDay: run.runDay,
        workflowStatus: run.workflowStatus,
        meetUpPoint: run.meetUpPoint,
        startTimeHour: run.startTimeHour,
        startTimeMinute: run.startTimeMinute,
        startTimePeriod: run.startTimePeriod,
        rsvps: run.city_run_rsvps.map((r) => ({
          id: r.id,
          status: r.status,
          athlete: r.Athlete,
        })),
      })),
      completed: completed.map((r) => ({
        ...formatCompletedRunFeedItem(r),
        workflowStatus: r.workflowStatus,
        postRunPublished: r.postRunPublished,
      })),
    });
  } catch (error: unknown) {
    console.error('[GET leader runs] Error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load runs' }, { status: 500 });
  }
}

/**
 * POST /api/runclub/[slug]/leader/runs
 * Create a club city run (same prod surface Company uses via /api/runs/create).
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const auth = await requireRunClubLeader(request, { slug });
    if ('error' in auth) {
      return leaderAuthFailureResponse(auth);
    }

    const body = (await request.json()) as {
      title?: string;
      runDay?: string;
      timezone?: string;
      meetUpPoint?: string;
      meetUpCity?: string | null;
      meetUpState?: string | null;
      description?: string | null;
      totalMiles?: number | string | null;
      pace?: string | null;
    };

    const run = await createCityRunForClubLeader({
      runClubId: auth.club.id,
      athleteGeneratedId: auth.athlete.id,
      input: {
        title: body.title ?? '',
        runDay: body.runDay ?? '',
        timezone: body.timezone ?? '',
        meetUpPoint: body.meetUpPoint ?? '',
        meetUpCity: body.meetUpCity,
        meetUpState: body.meetUpState,
        description: body.description,
        totalMiles: body.totalMiles,
        pace: body.pace,
      },
    });

    return NextResponse.json({ success: true, run });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create run';
    console.error('[POST leader runs]', error);
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
