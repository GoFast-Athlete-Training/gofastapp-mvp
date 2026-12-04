import { prisma } from '@/lib/prisma';
import { hasSocialRunLifecycle, isIndividualHostedRun } from '@/lib/city-run-type';
import {
  isCityRunPast,
  isCityRunWithinPostRunCheckinWindow,
  RUN_PAST_BUFFER_MS,
} from '@/lib/city-run-clock';
import { addCalendarDays, dateKeyFromDate } from '@/lib/calendar-date';

export { RUN_PAST_BUFFER_MS };

/** Post-run check-in / shout CTA only surfaces for this long after the trigger moment. */
export const POST_RUN_CTA_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const LOOKBACK_MS = POST_RUN_CTA_MAX_AGE_MS;

type RunClockRow = {
  runDay: string;
  startTimeHour?: number | null;
  startTimeMinute?: number | null;
  startTimePeriod?: string | null;
  timezone: string | null;
  race_registry?: { timezone: string | null } | null;
};

function runClock(run: RunClockRow) {
  return {
    runDay: run.runDay,
    startTimeHour: run.startTimeHour,
    startTimeMinute: run.startTimeMinute,
    startTimePeriod: run.startTimePeriod,
    timezone: run.race_registry?.timezone ?? run.timezone ?? '',
  };
}

/** RSVP check-in prompt: run ended recently enough to still nudge check-in. */
export function isRunWithinPostRunCheckinCtaWindow(
  run: RunClockRow,
  nowMs = Date.now()
): boolean {
  return isCityRunWithinPostRunCheckinWindow(runClock(run), nowMs);
}

/** Shout prompt after check-in: only fresh for 24h from check-in time. */
export function isCheckinWithinPostRunShoutCtaWindow(
  checkedInAt: Date,
  nowMs = Date.now()
): boolean {
  return nowMs - checkedInAt.getTime() <= POST_RUN_CTA_MAX_AGE_MS;
}

const RUN_CLUB_SELECT = {
  id: true,
  slug: true,
  name: true,
  logoUrl: true,
  city: true,
} as const;

const RUN_CLOCK_SELECT = {
  id: true,
  title: true,
  runDay: true,
  startTimeHour: true,
  startTimeMinute: true,
  startTimePeriod: true,
  timezone: true,
  race_registry: { select: { timezone: true } },
  cityRunType: true,
  runClubId: true,
  athleteGeneratedId: true,
  runClub: { select: RUN_CLUB_SELECT },
} as const;

export type CityRunPostRunShoutCta = {
  type: 'cityRunPostRunShoutCta';
  runId: string;
  runTitle: string;
  runDay: string;
  cityRunType?: string | null;
  runClub: {
    id: string;
    slug: string;
    name: string;
    logoUrl: string | null;
    city: string | null;
  } | null;
  hasCheckin: boolean;
  checkedInAt: string | null;
  hasShout: boolean;
  garminLinked: boolean;
  activitySummary: {
    id: string;
    activityName: string | null;
    startTime: string | null;
    distanceMeters: number | null;
  } | null;
  ctaTarget: 'checkin' | 'shouts' | 'view-run';
};

export async function findCityRunPostRunShoutCta(
  athleteId: string
): Promise<CityRunPostRunShoutCta | null> {
  const since = new Date(Date.now() - LOOKBACK_MS);

  const checkins = await prisma.city_run_checkins.findMany({
    where: {
      athleteId,
      checkedInAt: { gte: since },
    },
    include: {
      city_runs: { select: RUN_CLOCK_SELECT },
    },
    orderBy: { checkedInAt: 'desc' },
  });

  for (const checkin of checkins) {
    const run = checkin.city_runs;
    if (!run || !hasSocialRunLifecycle(run) || !isCityRunPast(runClock(run))) continue;
    if (!isCheckinWithinPostRunShoutCtaWindow(checkin.checkedInAt)) continue;
    if (checkin.runShouts?.trim()) continue;

    const isIndividual = isIndividualHostedRun(run);
    if (isIndividual) {
      const iRanStamp = await prisma.planned_workouts.findFirst({
        where: { athleteId, cityRunId: run.id },
        select: { iRanAt: true },
      });
      if (!iRanStamp?.iRanAt) continue;
    }

    const link = await prisma.city_run_activity_links.findUnique({
      where: { cityRunId_athleteId: { cityRunId: run.id, athleteId } },
      include: {
        athlete_activities: {
          select: {
            id: true,
            activityName: true,
            startTime: true,
            distance: true,
          },
        },
      },
    });

    const ctaTarget = isIndividual ? 'view-run' : 'shouts';

    return {
      type: 'cityRunPostRunShoutCta',
      runId: run.id,
      runTitle: run.title,
      runDay: run.runDay,
      cityRunType: run.cityRunType,
      runClub: run.runClub,
      hasCheckin: true,
      checkedInAt: checkin.checkedInAt.toISOString(),
      hasShout: false,
      garminLinked: Boolean(link?.activityId),
      activitySummary: link?.athlete_activities
        ? {
            id: link.athlete_activities.id,
            activityName: link.athlete_activities.activityName,
            startTime: link.athlete_activities.startTime?.toISOString() ?? null,
            distanceMeters: link.athlete_activities.distance ?? null,
          }
        : null,
      ctaTarget,
    };
  }

  const goingRsvps = await prisma.city_run_rsvps.findMany({
    where: {
      athleteId,
      status: 'going',
      city_runs: {
        runDay: { gte: addCalendarDays(dateKeyFromDate(since), -1) },
      },
    },
    include: {
      city_runs: { select: RUN_CLOCK_SELECT },
    },
  });

  const sortedGoingRsvps = goingRsvps.sort(
    (a, b) => b.city_runs.runDay.localeCompare(a.city_runs.runDay)
  );

  for (const rsvp of sortedGoingRsvps) {
    const run = rsvp.city_runs;
    if (!run || !hasSocialRunLifecycle(run) || !isCityRunPast(runClock(run))) continue;
    if (!isRunWithinPostRunCheckinCtaWindow(run)) continue;

    const existingCheckin = await prisma.city_run_checkins.findUnique({
      where: { runId_athleteId: { runId: run.id, athleteId } },
    });
    if (existingCheckin) continue;

    const iRanStamp = await prisma.planned_workouts.findFirst({
      where: { athleteId, cityRunId: run.id },
      select: { iRanAt: true, iRanDeclined: true },
    });
    if (iRanStamp?.iRanAt || iRanStamp?.iRanDeclined) continue;

    const activityLink = await prisma.city_run_activity_links.findUnique({
      where: { cityRunId_athleteId: { cityRunId: run.id, athleteId } },
      include: {
        athlete_activities: {
          select: {
            id: true,
            activityName: true,
            startTime: true,
            distance: true,
          },
        },
      },
    });

    const garminLinked = Boolean(activityLink?.activityId);

    return {
      type: 'cityRunPostRunShoutCta',
      runId: run.id,
      runTitle: run.title,
      runDay: run.runDay,
      cityRunType: run.cityRunType,
      runClub: run.runClub,
      hasCheckin: false,
      checkedInAt: null,
      hasShout: false,
      garminLinked,
      activitySummary: activityLink?.athlete_activities
        ? {
            id: activityLink.athlete_activities.id,
            activityName: activityLink.athlete_activities.activityName,
            startTime: activityLink.athlete_activities.startTime?.toISOString() ?? null,
            distanceMeters: activityLink.athlete_activities.distance ?? null,
          }
        : null,
      ctaTarget: 'checkin',
    };
  }

  return null;
}
