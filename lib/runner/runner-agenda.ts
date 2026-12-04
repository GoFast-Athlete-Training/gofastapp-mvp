import {
  isCityRunLiveForCheckin,
  isCityRunPast,
  isCityRunToday,
} from '@/lib/city-run-clock';
import { hasSocialRunLifecycle } from '@/lib/city-run-type';
import { localTodayKey, ymdFromDate } from '@/lib/training/plan-utils';
import { prisma } from '@/lib/prisma';
import { isHostRsvpRole, RSVP_ROLE_HOST } from '@/lib/city-run/rsvp-role';
import { isAttendingCityRunRsvp } from '@/lib/city-run/rsvp-attendance';
import { isCityRunUpcomingForLists } from '@/lib/city-run/execution-status';
import type { CityRunExecutionStatus } from '@prisma/client';
import { getPublicRunDetailPageUrl } from '@/lib/public-run-detail-url';
import {
  buildRunnerAgenda,
  type RunnerAgendaItem,
  type RunnerAgendaPayload,
  type RunnerJoinedRun,
  type RunnerStandaloneWorkoutRun,
} from '@/lib/runner/build-runner-agenda';

export type {
  RunnerAgendaItem,
  RunnerAgendaItemKind,
  RunnerAgendaPayload,
  RunnerJoinedRun,
  RunnerPlanSession,
  RunnerPlannedWorkoutPreview,
  RunnerStandaloneWorkoutRun,
} from '@/lib/runner/build-runner-agenda';

export { buildRunnerAgenda };

function mapRunClock(run: {
  runDay: string;
  startTimeHour: number | null;
  startTimeMinute: number | null;
  startTimePeriod: string | null;
  timezone: string;
}) {
  return {
    runDay: run.runDay,
    startTimeHour: run.startTimeHour,
    startTimeMinute: run.startTimeMinute,
    startTimePeriod: run.startTimePeriod,
    timezone: run.timezone,
  };
}

const cityRunSelect = {
  id: true,
  slug: true,
  title: true,
  runDay: true,
  citySlug: true,
  cityRunType: true,
  meetUpPoint: true,
  meetUpCity: true,
  meetUpState: true,
  totalMiles: true,
  pace: true,
  workoutDescription: true,
  startTimeHour: true,
  startTimeMinute: true,
  startTimePeriod: true,
  timezone: true,
  race_registry: { select: { timezone: true } },
  cityRunExecutionStatus: true,
  workoutId: true,
  plannedWorkoutId: true,
  workout: { select: { id: true, title: true, workoutType: true } },
  plannedWorkout: { select: { id: true, title: true, workoutType: true } },
  runClubId: true,
  runClub: {
    select: { slug: true, name: true, logoUrl: true },
  },
  city_run_checkins: {
    select: { id: true, checkedInAt: true },
  },
} as const;

function mapCityRunToJoinedRun(
  run: {
    id: string;
    slug: string | null;
    title: string;
    runDay: string;
    citySlug: string | null;
    cityRunType: string | null;
    meetUpPoint: string;
    meetUpCity: string | null;
    meetUpState: string | null;
    totalMiles: number | null;
    pace: string | null;
    workoutDescription: string | null;
    startTimeHour: number | null;
    startTimeMinute: number | null;
    startTimePeriod: string | null;
    timezone: string | null;
    race_registry: { timezone: string | null } | null;
    cityRunExecutionStatus: CityRunExecutionStatus;
    workoutId: string | null;
    plannedWorkoutId: string | null;
    workout: { id: string; title: string | null; workoutType: string | null } | null;
    plannedWorkout: { id: string; title: string | null; workoutType: string | null } | null;
    runClubId: string | null;
    runClub: { slug: string; name: string; logoUrl: string | null } | null;
    city_run_checkins: Array<{ id: string; checkedInAt: Date }>;
  },
  rsvpRole: string | null,
  nowMs: number,
): RunnerJoinedRun {
  const timezone = run.race_registry?.timezone ?? run.timezone;
  if (!timezone) throw new Error(`City run ${run.id} is missing canonical timezone context`);
  const clock = mapRunClock({ ...run, timezone });
  const checkin = run.city_run_checkins[0] ?? null;
  const dateKey = run.runDay;
  return {
    id: run.id,
    slug: run.slug,
    title: run.title,
    runDay: run.runDay,
    dateKey,
    city: run.citySlug,
    cityRunType: run.cityRunType,
    meetUpPoint: run.meetUpPoint,
    meetUpCity: run.meetUpCity,
    meetUpState: run.meetUpState,
    totalMiles: run.totalMiles,
    pace: run.pace,
    workoutDescription: run.workoutDescription,
    startTimeHour: run.startTimeHour,
    startTimeMinute: run.startTimeMinute,
    startTimePeriod: run.startTimePeriod,
    timezone,
    runClub: run.runClub,
    runClubId: run.runClubId,
    plannedWorkoutId: run.plannedWorkoutId,
    plannedWorkoutPreview: run.plannedWorkout
      ? {
          id: run.plannedWorkout.id,
          title: run.plannedWorkout.title?.trim() || run.title,
          workoutType: run.plannedWorkout.workoutType?.trim() || 'Run',
          segments: [],
        }
      : run.workout
        ? {
            id: run.workout.id,
            title: run.workout.title?.trim() || run.title,
            workoutType: run.workout.workoutType?.trim() || 'Run',
            segments: [],
          }
        : null,
    workoutId: run.workoutId,
    rsvpRole,
    hasCheckin: Boolean(checkin),
    checkedInAt: checkin?.checkedInAt.toISOString() ?? null,
    isPast: isCityRunPast(clock, nowMs),
    isToday: isCityRunToday(clock, new Date(nowMs)),
    isLive: isCityRunLiveForCheckin(clock, nowMs),
    needsWereYouThere: false,
    supportsCheckin: hasSocialRunLifecycle(run),
    cityRunExecutionStatus: run.cityRunExecutionStatus,
    inviteShareUrl: getPublicRunDetailPageUrl({
      id: run.id,
      slug: run.slug,
      cityRunType: run.cityRunType,
      runClub: run.runClub?.slug ? { slug: run.runClub.slug } : null,
    }),
  };
}

function joinedRunToAgendaItem(run: RunnerJoinedRun): RunnerAgendaItem {
  return {
    id: `run:${run.id}`,
    dateKey: run.dateKey,
    kind: 'joined-run-only',
    isToday: run.isToday,
    sortPriority: run.isToday ? 0 : run.dateKey < localTodayKey() ? 3 : 4,
    plan: null,
    joinedRun: run,
  };
}

/** Runner hub agenda — city runs created or signed up (role lookup). */
export async function fetchRunnerAgendaForAthlete(
  athleteId: string,
  opts?: { todayKey?: string; nowMs?: number },
): Promise<RunnerAgendaPayload> {
  const todayKey = opts?.todayKey ?? localTodayKey();
  const nowMs = opts?.nowMs ?? Date.now();

  const rsvps = await prisma.city_run_rsvps.findMany({
    where: { athleteId },
    include: {
      city_runs: {
        select: {
          ...cityRunSelect,
          city_run_checkins: {
            where: { athleteId },
            select: { id: true, checkedInAt: true },
            take: 1,
          },
        },
      },
    },
    orderBy: { city_runs: { runDay: 'asc' } },
    take: 80,
  });

  const onRunRsvps = rsvps.filter((r) => isAttendingCityRunRsvp(r));
  const rsvpRunIds = new Set(onRunRsvps.map((r) => r.runId));

  const createdWithoutRsvp = await prisma.city_runs.findMany({
    where: {
      athleteGeneratedId: athleteId,
      id: { notIn: [...rsvpRunIds] },
    },
    select: {
      ...cityRunSelect,
      city_run_checkins: {
        where: { athleteId },
        select: { id: true, checkedInAt: true },
        take: 1,
      },
    },
    orderBy: { runDay: 'asc' },
    take: 40,
  });

  const joinedRuns: RunnerJoinedRun[] = [
    ...onRunRsvps.map((r) =>
      mapCityRunToJoinedRun(r.city_runs, r.role ?? null, nowMs),
    ),
    ...createdWithoutRsvp.map((run) =>
      mapCityRunToJoinedRun(run, RSVP_ROLE_HOST, nowMs),
    ),
  ];

  const byId = new Map<string, RunnerJoinedRun>();
  for (const run of joinedRuns) {
    byId.set(run.id, run);
  }
  const deduped = [...byId.values()].sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  const upcomingRuns = deduped.filter(
    (run) =>
      run.dateKey >= todayKey && isCityRunUpcomingForLists(run.cityRunExecutionStatus),
  );
  const pastRuns = deduped
    .filter(
      (run) =>
        run.dateKey < todayKey || !isCityRunUpcomingForLists(run.cityRunExecutionStatus),
    )
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey));

  const allItems = upcomingRuns.map((run) => joinedRunToAgendaItem(run));

  const hostedItems: RunnerAgendaItem[] = [];
  const memberItems: RunnerAgendaItem[] = [];
  for (const item of allItems) {
    if (isHostRsvpRole(item.joinedRun?.rsvpRole)) {
      hostedItems.push(item);
    } else {
      memberItems.push(item);
    }
  }

  const pastItems = pastRuns.map((run) => joinedRunToAgendaItem(run));

  const todayStart = new Date(`${todayKey}T00:00:00.000Z`);
  const standaloneRows = await prisma.workouts.findMany({
    where: {
      athleteId,
      planId: null,
      date: { gte: todayStart },
      skippedAt: null,
      NOT: {
        OR: [
          { actualDistanceMeters: { gt: 0 } },
          { actualDurationSeconds: { gt: 0 } },
        ],
      },
    },
    select: {
      id: true,
      title: true,
      workoutType: true,
      date: true,
      description: true,
      estimatedDistanceInMeters: true,
    },
    orderBy: { date: 'asc' },
    take: 40,
  });

  const upcomingStandaloneRuns: RunnerStandaloneWorkoutRun[] = standaloneRows
    .filter((w) => w.date != null)
    .map((w) => ({
      id: w.id,
      title: w.title?.trim() || 'Run',
      workoutType: w.workoutType,
      dateKey: ymdFromDate(w.date!),
      description: w.description?.trim() || null,
      estimatedDistanceInMeters: w.estimatedDistanceInMeters,
    }));

  return {
    todayKey,
    hasActivePlan: false,
    hostedItems,
    memberItems,
    items: allItems,
    pastItems,
    upcomingStandaloneRuns,
  };
}
