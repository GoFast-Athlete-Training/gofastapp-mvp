export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { adminAuth } from '@/lib/firebaseAdmin';
import { getAthleteById } from '@/lib/domain-athlete';
import { ATHLETE_ID_HEADER } from '@/lib/gofast-request-headers';
import { prisma } from '@/lib/prisma';
import {
  getActiveMemberCount,
  getViewerMembership,
} from '@/lib/domain-runclub';
import {
  completedRunFeedWindowStart,
  formatCompletedRunFeedItem,
} from '@/lib/runclub/completed-run-feed';
import { addCalendarDays, dateKeyFromDate } from '@/lib/calendar-date';
import { isCityRunPast } from '@/lib/city-run-clock';

/**
 * GET /api/runclub/[slug]
 *
 * Authenticated. Returns the RunClub container data:
 *  - club identity (name, logo, city, social links)
 *  - membership count + current viewer membership status
 *  - announcements and club events (non-run programming)
 *  - upcoming city_runs with per-run RSVP status and goingAthletes for the hub hero
 *  - completedRunFeed: manager-published post-run recaps (last ~2 weeks)
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let decodedToken;
    try {
      decodedToken = await adminAuth.verifyIdToken(authHeader.substring(7));
    } catch {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    // Athlete is optional — RSVP status is hydrated if present
    let athlete: { id: string; firebaseId: string | null } | null = null;
    const sessionAthleteId = request.headers.get(ATHLETE_ID_HEADER)?.trim();
    if (sessionAthleteId) {
      const byId = await getAthleteById(sessionAthleteId);
      if (byId?.firebaseId && byId.firebaseId === decodedToken.uid) {
        athlete = { id: byId.id, firebaseId: byId.firebaseId };
      }
    }

    const { slug } = await params;

    const club = await prisma.run_clubs.findUnique({
      where: { slug },
      select: {
        id: true,
        slug: true,
        name: true,
        logoUrl: true,
        city: true,
        state: true,
        neighborhood: true,
        description: true,
        allRunsDescription: true,
        websiteUrl: true,
        instagramUrl: true,
        stravaUrl: true,
      },
    });

    if (!club) {
      return NextResponse.json({ error: 'Run club not found' }, { status: 404 });
    }

    const now = new Date();
    const membership = await getViewerMembership(club.id, athlete?.id ?? null);
    const isMember = membership?.isMember ?? false;

    const announcementVisibility = isMember
      ? ['public', 'members']
      : ['public'];

    const eventVisibility = isMember
      ? ['public', 'members']
      : ['public'];

    const windowStart = completedRunFeedWindowStart(now);
    const todayFloor = addCalendarDays(dateKeyFromDate(now), -1);
    const tomorrowCeiling = addCalendarDays(dateKeyFromDate(now), 2);

    const [
      memberCount,
      announcements,
      upcomingEvents,
      upcomingRuns,
      completedRunFeedRaw,
    ] = await Promise.all([
      getActiveMemberCount(club.id),
      prisma.run_club_announcements.findMany({
        where: {
          runClubId: club.id,
          visibility: { in: announcementVisibility },
        },
        orderBy: { publishedAt: 'desc' },
        take: 5,
        select: {
          id: true,
          title: true,
          body: true,
          visibility: true,
          publishedAt: true,
          Athlete: {
            select: {
              firstName: true,
              lastName: true,
              photoURL: true,
            },
          },
        },
      }),
      prisma.run_club_events.findMany({
        where: {
          runClubId: club.id,
          visibility: { in: eventVisibility },
          startsAt: { gte: now },
        },
        orderBy: { startsAt: 'asc' },
        take: 10,
        select: {
          id: true,
          title: true,
          description: true,
          eventType: true,
          startsAt: true,
          endsAt: true,
          location: true,
          visibility: true,
          run_club_event_rsvps: athlete
            ? {
                where: { athleteId: athlete.id },
                select: { status: true },
              }
            : false,
          _count: {
            select: {
              run_club_event_rsvps: {
                where: { status: 'going' },
              },
            },
          },
        },
      }),
      // Upcoming: today and future, soonest first
      prisma.city_runs.findMany({
        where: { runClubId: club.id, runDay: { gte: todayFloor } },
        orderBy: { runDay: 'asc' },
        take: 20,
        select: {
          id: true,
          slug: true,
          title: true,
          runDay: true,
          dayOfWeek: true,
          meetUpPoint: true,
          meetUpCity: true,
          meetUpState: true,
          startTimeHour: true,
          startTimeMinute: true,
          startTimePeriod: true,
          timezone: true,
          totalMiles: true,
          pace: true,
          city_run_rsvps: {
            select: {
              id: true,
              athleteId: true,
              status: true,
              Athlete: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  photoURL: true,
                },
              },
            },
          },
        },
      }),
      // Completed club runs in rolling window — published post-run recaps for hub feed
      prisma.city_runs.findMany({
        where: {
          runClubId: club.id,
          runDay: { lt: tomorrowCeiling, gte: windowStart },
          OR: [
            { cityRunExecutionStatus: 'RAN' },
            { postRunPublished: true },
          ],
        },
        orderBy: { runDay: 'desc' },
        take: 20,
        select: {
          id: true,
          slug: true,
          title: true,
          runDay: true,
          timezone: true,
          startTimeHour: true,
          startTimeMinute: true,
          startTimePeriod: true,
          meetUpPoint: true,
          postRunNote: true,
          postRunPhotoUrl: true,
          postRunPublishedAt: true,
        },
      }),
    ]);

    const announcementsFormatted = announcements.map((item) => ({
      id: item.id,
      title: item.title,
      body: item.body,
      visibility: item.visibility,
      publishedAt: item.publishedAt.toISOString(),
      author: {
        firstName: item.Athlete?.firstName ?? null,
        lastName: item.Athlete?.lastName ?? null,
        photoURL: item.Athlete?.photoURL ?? null,
      },
    }));

    const upcomingEventsFormatted = upcomingEvents.map((event) => ({
      id: event.id,
      title: event.title,
      description: event.description,
      eventType: event.eventType,
      startsAt: event.startsAt.toISOString(),
      endsAt: event.endsAt?.toISOString() ?? null,
      location: event.location,
      visibility: event.visibility,
      rsvpCount: event._count.run_club_event_rsvps,
      myRsvpStatus:
        Array.isArray(event.run_club_event_rsvps) && event.run_club_event_rsvps.length > 0
          ? event.run_club_event_rsvps[0].status
          : null,
    }));

    const upcomingFormatted = upcomingRuns.filter((run) =>
      Boolean(run.timezone) && !isCityRunPast({
        runDay: run.runDay,
        timezone: run.timezone!,
        startTimeHour: run.startTimeHour,
        startTimeMinute: run.startTimeMinute,
        startTimePeriod: run.startTimePeriod,
      }, now.getTime())
    ).slice(0, 10).map((run) => {
      const goingRsvps = run.city_run_rsvps.filter((r) => r.status === 'going');
      const myRsvp = athlete
        ? run.city_run_rsvps.find((r) => r.athleteId === athlete!.id)
        : null;
      return {
        id: run.id,
        slug: run.slug,
        title: run.title,
        runDay: run.runDay,
        dayOfWeek: run.dayOfWeek,
        meetUpPoint: run.meetUpPoint,
        meetUpCity: run.meetUpCity,
        meetUpState: run.meetUpState,
        startTimeHour: run.startTimeHour,
        startTimeMinute: run.startTimeMinute,
        startTimePeriod: run.startTimePeriod,
        totalMiles: run.totalMiles,
        pace: run.pace,
        rsvpCount: goingRsvps.length,
        myRsvpStatus: myRsvp?.status ?? null,
        goingAthletes: goingRsvps.slice(0, 8).map((r) => ({
          id: r.Athlete?.id ?? r.athleteId,
          firstName: r.Athlete?.firstName ?? null,
          lastName: r.Athlete?.lastName ?? null,
          photoURL: r.Athlete?.photoURL ?? null,
        })),
      };
    });

    const completedRunFeed = completedRunFeedRaw.filter((run) =>
      Boolean(run.timezone) && isCityRunPast({
        runDay: run.runDay,
        timezone: run.timezone!,
        startTimeHour: run.startTimeHour,
        startTimeMinute: run.startTimeMinute,
        startTimePeriod: run.startTimePeriod,
      }, now.getTime())
    ).map(formatCompletedRunFeedItem);

    return NextResponse.json({
      success: true,
      club,
      memberCount,
      membership,
      announcements: announcementsFormatted,
      upcomingEvents: upcomingEventsFormatted,
      upcomingRuns: upcomingFormatted,
      completedRunFeed,
    });
  } catch (error: any) {
    console.error('[GET /api/runclub/[slug]] Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to load run club', details: error?.message },
      { status: 500 }
    );
  }
}
