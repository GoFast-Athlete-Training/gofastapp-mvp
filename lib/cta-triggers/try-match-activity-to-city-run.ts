import { prisma } from '@/lib/prisma';
import { RUNNING_ACTIVITY_TYPES } from '@/lib/training/activity-type-sets';
import { stampPlannedWorkoutIRan } from '@/lib/planned-workouts/i-ran';
import { addCalendarDays, dateKeyFromDate } from '@/lib/calendar-date';
import { todayKeyInTimezone } from '@/lib/run-discover-freshness';

const CITY_RUN_MATCH_WINDOW_MINUTES = 36 * 60;

export type CityRunActivityMatchResult = {
  linked: boolean;
  cityRunId?: string;
  runClubSlug?: string | null;
  autoCheckin?: boolean;
  credited?: boolean;
};

function isRunningActivityType(activityType: string | null | undefined): boolean {
  if (!activityType) return true;
  return RUNNING_ACTIVITY_TYPES.has(activityType.toUpperCase());
}

function generateLinkId() {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 15);
  return `c${timestamp}${random}`;
}

function generateCheckinId() {
  return generateLinkId();
}

function activityNearRun(
  activityStart: Date,
  runDay: string,
  startTimeHour: number | null,
  startTimeMinute: number | null,
  startTimePeriod: string | null,
  timezone: string
): boolean {
  if (startTimeHour == null || !timezone) return false;
  const activityDay = todayKeyInTimezone(activityStart, timezone);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(activityStart);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  const activityMinutes = read('hour') * 60 + read('minute');
  let hour = startTimeHour;
  const period = startTimePeriod?.toUpperCase();
  if (period === 'PM' && hour < 12) hour += 12;
  if (period === 'AM' && hour === 12) hour = 0;
  const runMinutes = hour * 60 + (startTimeMinute ?? 0);
  const dayOffset = [-2, -1, 0, 1, 2].find(
    (offset) => addCalendarDays(activityDay, offset) === runDay
  );
  if (dayOffset == null) return false;
  return Math.abs(dayOffset * 1440 + runMinutes - activityMinutes) <=
    CITY_RUN_MATCH_WINDOW_MINUTES;
}

function normalizeLabel(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

function labelMatchesActivity(label: string | null | undefined, activityName: string | null | undefined): boolean {
  const needle = normalizeLabel(label);
  const haystack = normalizeLabel(activityName);
  if (!needle || !haystack) return false;
  return haystack.includes(needle) || needle.includes(haystack);
}

async function creditCityRunFromStamp(params: {
  athleteId: string;
  cityRunId: string;
  activityId: string;
  runClubSlug: string | null;
}): Promise<CityRunActivityMatchResult> {
  const existingLink = await prisma.city_run_activity_links.findUnique({
    where: {
      cityRunId_athleteId: { cityRunId: params.cityRunId, athleteId: params.athleteId },
    },
  });

  if (existingLink?.activityId) {
    return {
      linked: false,
      cityRunId: params.cityRunId,
      runClubSlug: params.runClubSlug,
    };
  }

  const existingCheckin = await prisma.city_run_checkins.findUnique({
    where: { runId_athleteId: { runId: params.cityRunId, athleteId: params.athleteId } },
  });

  if (!existingCheckin) {
    await prisma.city_run_checkins.create({
      data: {
        id: generateCheckinId(),
        runId: params.cityRunId,
        athleteId: params.athleteId,
        checkedInAt: new Date(),
        updatedAt: new Date(),
      },
    });
  }

  await stampPlannedWorkoutIRan({
    athleteId: params.athleteId,
    cityRunId: params.cityRunId,
    role: 'running',
  }).catch(() => {
    /* stamp may not exist if athlete never RSVPed — checkin row still credits */
  });

  await prisma.city_run_activity_links.upsert({
    where: { cityRunId_athleteId: { cityRunId: params.cityRunId, athleteId: params.athleteId } },
    update: {
      activityId: params.activityId,
      linkedManually: false,
    },
    create: {
      id: generateLinkId(),
      cityRunId: params.cityRunId,
      athleteId: params.athleteId,
      activityId: params.activityId,
      linkedManually: false,
    },
  });

  console.log('✅ city run stamp credited via activity match', {
    activityId: params.activityId,
    cityRunId: params.cityRunId,
    athleteId: params.athleteId,
    autoCheckin: !existingCheckin,
  });

  return {
    linked: true,
    cityRunId: params.cityRunId,
    runClubSlug: params.runClubSlug,
    autoCheckin: !existingCheckin,
    credited: true,
  };
}

async function matchStampedPlannedWorkout(
  activity: {
    id: string;
    athleteId: string;
    activityName: string | null;
    startTime: Date | null;
    summaryData: unknown;
  }
): Promise<CityRunActivityMatchResult | null> {
  if (!activity.startTime) return null;

  const activityDay = dateKeyFromDate(activity.startTime);

  const stamps = await prisma.planned_workouts.findMany({
    where: {
      athleteId: activity.athleteId,
      cityRunId: { not: null },
      planDay: {
        gte: addCalendarDays(activityDay, -2),
        lte: addCalendarDays(activityDay, 2),
      },
    },
    include: {
      city_run: {
        select: {
          id: true,
          runDay: true,
          startTimeHour: true,
          startTimeMinute: true,
          startTimePeriod: true,
          timezone: true,
          race_registry: { select: { timezone: true } },
          runClub: { select: { slug: true } },
        },
      },
    },
    orderBy: { updatedAt: 'desc' },
  });

  if (stamps.length === 0) return null;

  let candidates = stamps;

  const byLabel = candidates.filter((s) =>
    labelMatchesActivity(s.cityRunMatchLabel, activity.activityName)
  );
  if (byLabel.length === 1 && byLabel[0].cityRunId && byLabel[0].city_run) {
    return creditCityRunFromStamp({
      athleteId: activity.athleteId,
      cityRunId: byLabel[0].cityRunId,
      activityId: activity.id,
      runClubSlug: byLabel[0].city_run.runClub?.slug ?? null,
    });
  }
  if (byLabel.length > 1) {
    console.log('city-run stamp match skipped: ambiguous label', {
      activityId: activity.id,
      labels: byLabel.map((s) => s.cityRunMatchLabel),
    });
    return null;
  }

  const timeCandidates = candidates.filter((stamp) => {
    const run = stamp.city_run;
    if (!run) return false;
    return activityNearRun(
      activity.startTime!,
      run.runDay,
      run.startTimeHour,
      run.startTimeMinute,
      run.startTimePeriod,
      run.race_registry?.timezone ?? run.timezone ?? ''
    );
  });

  if (timeCandidates.length === 1 && timeCandidates[0].cityRunId && timeCandidates[0].city_run) {
    return creditCityRunFromStamp({
      athleteId: activity.athleteId,
      cityRunId: timeCandidates[0].cityRunId,
      activityId: activity.id,
      runClubSlug: timeCandidates[0].city_run.runClub?.slug ?? null,
    });
  }

  if (timeCandidates.length > 1) {
    console.log('city-run stamp match skipped: ambiguous time window', {
      activityId: activity.id,
      candidateRunIds: timeCandidates.map((s) => s.cityRunId),
    });
  }

  return null;
}

/**
 * After Garmin ingest: credit club City Run stamps first (auto check-in + link),
 * then fall back to check-in-first linking for legacy flows.
 */
export async function tryMatchActivityToCityRun(
  activityId: string
): Promise<CityRunActivityMatchResult> {
  const activity = await prisma.athlete_activities.findUnique({
    where: { id: activityId },
  });

  if (!activity?.startTime || !isRunningActivityType(activity.activityType)) {
    return { linked: false };
  }

  const stampMatch = await matchStampedPlannedWorkout(activity);
  if (stampMatch) {
    return stampMatch;
  }

  const activityStartMs = activity.startTime.getTime();

  const checkins = await prisma.city_run_checkins.findMany({
    where: {
      athleteId: activity.athleteId,
      checkedInAt: {
        gte: new Date(activityStartMs - 7 * 24 * 60 * 60 * 1000),
      },
    },
    include: {
      city_runs: {
        select: {
          id: true,
          runDay: true,
          startTimeHour: true,
          startTimeMinute: true,
          startTimePeriod: true,
          timezone: true,
          race_registry: { select: { timezone: true } },
          runClub: { select: { slug: true } },
        },
      },
    },
    orderBy: { checkedInAt: 'desc' },
  });

  const candidates = checkins.filter((checkin) => {
    const run = checkin.city_runs;
    if (!run) return false;
    return activityNearRun(
      activity.startTime!,
      run.runDay,
      run.startTimeHour,
      run.startTimeMinute,
      run.startTimePeriod,
      run.race_registry?.timezone ?? run.timezone ?? ''
    );
  });

  if (candidates.length !== 1) {
    if (candidates.length > 1) {
      console.log('city-run activity match skipped: ambiguous check-in candidates', {
        activityId,
        candidateRunIds: candidates.map((c) => c.runId),
      });
    }
    return { linked: false };
  }

  const cityRunId = candidates[0].runId;
  const runClubSlug = candidates[0].city_runs?.runClub?.slug ?? null;

  const existingLink = await prisma.city_run_activity_links.findUnique({
    where: { cityRunId_athleteId: { cityRunId, athleteId: activity.athleteId } },
  });

  if (existingLink?.activityId) {
    return { linked: false, cityRunId, runClubSlug };
  }

  await prisma.city_run_activity_links.upsert({
    where: { cityRunId_athleteId: { cityRunId, athleteId: activity.athleteId } },
    update: {
      activityId,
      linkedManually: false,
    },
    create: {
      id: generateLinkId(),
      cityRunId,
      athleteId: activity.athleteId,
      activityId,
      linkedManually: false,
    },
  });

  console.log('✅ city_run_activity_links auto-linked (check-in first)', {
    activityId,
    cityRunId,
    athleteId: activity.athleteId,
  });

  return { linked: true, cityRunId, runClubSlug };
}
