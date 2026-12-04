import { Prisma } from "@prisma/client";
import {
  addCalendarDays,
  dateKeyFromDate,
} from "@/lib/calendar-date";
import { prisma } from "@/lib/prisma";
import { generateUniqueCityRunSlug } from "@/lib/slug-utils";
import { inferRegionSlugFromCitySlug } from "@/lib/region-slug";
import { isClubRunAutoAdvanceEnabled } from "@/lib/club-run-auto-advance";
import { todayKeyInTimezone } from "@/lib/run-discover-freshness";

export type RunInstanceSummary = {
  id: string;
  title: string;
  runDay: string;
  published: boolean;
  workflowStatus: string;
  runSeriesId: string;
  runClubId: string | null;
  meetUpPoint?: string | null;
  citySlug?: string | null;
  slug?: string | null;
  stravaMapUrl?: string | null;
  mapImageUrl?: string | null;
};

export type InstanceLane = {
  runSeriesId: string;
  nextRun: RunInstanceSummary | null;
  expectedNextDateYmd: string | null;
  latestPriorRun: RunInstanceSummary | null;
  historicalRuns: RunInstanceSummary[];
  needsAdvance: boolean;
};

export type AdvanceResult = {
  runSeriesId: string;
  priorRunId: string;
  targetDateYmd: string;
  outcome: "found_existing" | "created" | "skipped_no_prior" | "error";
  runId?: string;
  error?: string;
};

/** How many weekly occurrence slots advance should keep filled ahead of today. */
export const DEFAULT_ADVANCE_HORIZON_WEEKS = 2;

function generateId(): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 15);
  return `c${timestamp}${random}`;
}

function mapRunSummary(run: {
  id: string;
  title: string;
  runDay: string;
  published: boolean;
  workflowStatus: string;
  runSeriesId: string | null;
  runClubId: string | null;
  meetUpPoint?: string | null;
  citySlug?: string | null;
  slug?: string | null;
  stravaMapUrl?: string | null;
  mapImageUrl?: string | null;
}): RunInstanceSummary | null {
  if (!run.runSeriesId) return null;
  return {
    id: run.id,
    title: run.title,
    runDay: run.runDay,
    published: run.published,
    workflowStatus: run.workflowStatus,
    runSeriesId: run.runSeriesId,
    runClubId: run.runClubId,
    meetUpPoint: run.meetUpPoint ?? null,
    citySlug: run.citySlug ?? null,
    slug: run.slug ?? null,
    stravaMapUrl: run.stravaMapUrl ?? null,
    mapImageUrl: run.mapImageUrl ?? null,
  };
}

function runInstanceDateSuffix(dateYmd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateYmd.trim());
  if (!m) return "";
  return ` (${Number(m[2])}/${Number(m[3])})`;
}

export function titleForAdvancedDate(priorTitle: string, targetYmd: string): string {
  const suffix = runInstanceDateSuffix(targetYmd);
  const withoutOldSuffix = priorTitle.replace(/\s*\(\d{1,2}\/\d{1,2}\)\s*$/, "").trim();
  return `${withoutOldSuffix}${suffix}`;
}

/** Next N weekly dates on or after today, stepping from the latest prior occurrence. */
export function getHorizonTargetDatesFromPrior(
  priorDay: string,
  horizonWeeks: number = DEFAULT_ADVANCE_HORIZON_WEEKS,
  today: string = dateKeyFromDate(new Date())
): string[] {
  let target = addCalendarDays(priorDay, 7);
  while (target < today) {
    target = addCalendarDays(target, 7);
  }
  const dates: string[] = [];
  for (let i = 0; i < horizonWeeks; i++) {
    dates.push(addCalendarDays(target, i * 7));
  }
  return dates;
}

export function computeLaneAdvanceState(
  latestPriorDay: string | null,
  futureOrTodayDays: string[],
  horizonWeeks: number = DEFAULT_ADVANCE_HORIZON_WEEKS,
  today: string = dateKeyFromDate(new Date())
): {
  needsAdvance: boolean;
  expectedNextDateYmd: string | null;
  horizonDates: string[];
} {
  if (!latestPriorDay) {
    return { needsAdvance: false, expectedNextDateYmd: null, horizonDates: [] };
  }
  const horizonDates = getHorizonTargetDatesFromPrior(
    latestPriorDay,
    horizonWeeks,
    today
  );
  const futureYmds = new Set(futureOrTodayDays);
  const missing = horizonDates.filter((d) => !futureYmds.has(d));
  return {
    needsAdvance: missing.length > 0,
    expectedNextDateYmd: missing[0] ?? null,
    horizonDates,
  };
}

const CLUB_RUN_SELECT = {
  id: true,
  title: true,
  runDay: true,
  published: true,
  workflowStatus: true,
  runSeriesId: true,
  runClubId: true,
  citySlug: true,
  regionSlug: true,
  slug: true,
  dayOfWeek: true,
  timezone: true,
  meetUpPoint: true,
  meetUpPlaceId: true,
  meetUpLat: true,
  meetUpLng: true,
  meetUpStreetAddress: true,
  meetUpCity: true,
  meetUpState: true,
  meetUpZip: true,
  endPoint: true,
  endStreetAddress: true,
  endCity: true,
  endState: true,
  totalMiles: true,
  pace: true,
  stravaMapUrl: true,
  stravaEventUrl: true,
  stravaText: true,
  webUrl: true,
  webText: true,
  igPostText: true,
  igPostGraphic: true,
  description: true,
  postRunActivity: true,
  routePhotos: true,
  mapImageUrl: true,
  staffNotes: true,
  startTimeHour: true,
  startTimeMinute: true,
  startTimePeriod: true,
  routeNeighborhood: true,
  runType: true,
  workoutDescription: true,
  directionsText: true,
  routeNotes: true,
  routeId: true,
  plannedWorkoutId: true,
  cityRunType: true,
  staffGeneratedId: true,
} as const;

/** All club runs with a parent series id, newest first. */
export async function fetchClubSeriesRuns(runClubId: string) {
  return prisma.city_runs.findMany({
    where: {
      runClubId,
      runSeriesId: { not: null },
    },
    select: CLUB_RUN_SELECT,
    orderBy: [{ runDay: "desc" }, { createdAt: "desc" }],
  });
}

async function findRunOnDate(
  runClubId: string,
  runSeriesId: string,
  dateYmd: string
) {
  return prisma.city_runs.findFirst({
    where: {
      runClubId,
      runSeriesId,
      runDay: dateYmd,
    },
    select: {
      id: true,
      title: true,
      runDay: true,
      published: true,
      workflowStatus: true,
      runSeriesId: true,
      runClubId: true,
    },
  });
}

/** Resolve next / historical lanes per parent runSeriesId (Product-only). */
export async function resolveClubInstanceLanes(
  runClubId: string
): Promise<InstanceLane[]> {
  const runs = await fetchClubSeriesRuns(runClubId);

  const bySeries = new Map<string, typeof runs>();
  for (const run of runs) {
    if (!run.runSeriesId) continue;
    const list = bySeries.get(run.runSeriesId) ?? [];
    list.push(run);
    bySeries.set(run.runSeriesId, list);
  }

  const lanes: InstanceLane[] = [];

  for (const [runSeriesId, seriesRuns] of bySeries) {
    const timezone = seriesRuns.find((run) => run.timezone)?.timezone;
    if (!timezone) continue;
    const today = todayKeyInTimezone(new Date(), timezone);
    const summaries = seriesRuns
      .map(mapRunSummary)
      .filter((r): r is RunInstanceSummary => r != null);

    const historical = summaries.filter((r) => r.runDay < today);
    const futureOrToday = summaries.filter((r) => r.runDay >= today);

    historical.sort((a, b) => b.runDay.localeCompare(a.runDay));
    futureOrToday.sort((a, b) => a.runDay.localeCompare(b.runDay));

    const latestPriorRun = historical[0] ?? null;
    const nextRun = futureOrToday[0] ?? null;

    const { needsAdvance, expectedNextDateYmd } = computeLaneAdvanceState(
      latestPriorRun?.runDay ?? null,
      futureOrToday.map((r) => r.runDay),
      DEFAULT_ADVANCE_HORIZON_WEEKS,
      today
    );

    lanes.push({
      runSeriesId,
      nextRun,
      expectedNextDateYmd,
      latestPriorRun,
      historicalRuns: historical,
      needsAdvance,
    });
  }

  lanes.sort((a, b) => {
    const aDate = a.nextRun?.runDay ?? a.latestPriorRun?.runDay ?? "";
    const bDate = b.nextRun?.runDay ?? b.latestPriorRun?.runDay ?? "";
    return bDate.localeCompare(aDate);
  });

  return lanes;
}

/** Clone a dated occurrence from prior run (route/workout/validate reset — see create payload). */
export async function duplicateRunForward(
  prior: Awaited<ReturnType<typeof fetchClubSeriesRuns>>[number],
  targetYmd: string,
  staffGeneratedId?: string | null,
  publishLive = false
) {
  const title = titleForAdvancedDate(prior.title, targetYmd);

  let clubSlug: string | null = null;
  if (prior.runClubId) {
    const club = await prisma.run_clubs.findUnique({
      where: { id: prior.runClubId },
      select: { slug: true },
    });
    clubSlug = club?.slug?.trim() || null;
  }

  let runSlug: string | null = null;
  try {
    runSlug = await generateUniqueCityRunSlug(title, {
      date: targetYmd,
      clubSlug,
    });
  } catch {
    runSlug = null;
  }

  const createData: Record<string, unknown> = {
    id: generateId(),
    citySlug: prior.citySlug,
    regionSlug: prior.regionSlug ?? inferRegionSlugFromCitySlug(prior.citySlug),
    slug: runSlug,
    runClubId: prior.runClubId,
    runSeriesId: prior.runSeriesId,
    staffGeneratedId: staffGeneratedId?.trim() || prior.staffGeneratedId || null,
    athleteGeneratedId: null,
    runCrewId: null,
    title,
    workflowStatus: publishLive ? "APPROVED" : "DEVELOP",
    published: publishLive,
    dayOfWeek: prior.dayOfWeek,
    runDay: targetYmd,
    startTimeHour: prior.startTimeHour,
    startTimeMinute: prior.startTimeMinute,
    startTimePeriod: prior.startTimePeriod,
    timezone: prior.timezone,
    meetUpPoint: prior.meetUpPoint,
    meetUpStreetAddress: prior.meetUpStreetAddress,
    meetUpCity: prior.meetUpCity,
    meetUpState: prior.meetUpState,
    meetUpZip: prior.meetUpZip,
    meetUpPlaceId: prior.meetUpPlaceId,
    meetUpLat: prior.meetUpLat,
    meetUpLng: prior.meetUpLng,
    endPoint: prior.endPoint,
    endStreetAddress: prior.endStreetAddress,
    endCity: prior.endCity,
    endState: prior.endState,
    totalMiles: prior.totalMiles,
    pace: prior.pace,
    stravaMapUrl: prior.stravaMapUrl,
    stravaEventUrl: prior.stravaEventUrl,
    stravaText: prior.stravaText,
    webUrl: prior.webUrl,
    webText: prior.webText,
    igPostText: prior.igPostText,
    igPostGraphic: prior.igPostGraphic,
    description: prior.description,
    postRunActivity: prior.postRunActivity,
    routePhotos: Prisma.JsonNull,
    mapImageUrl: null,
    staffNotes: prior.staffNotes,
    routeNeighborhood: prior.routeNeighborhood,
    runType: prior.runType,
    workoutDescription: prior.workoutDescription,
    directionsText: prior.directionsText,
    routeId: null,
    routeNotes: prior.routeNotes,
    dateValidate: false,
    timeValidate: false,
    meetupValidate: false,
    plannedWorkoutId: null,
    workoutId: null,
    cityRunType: prior.runClubId ? 'CLUB' : prior.cityRunType,
    clubReviewStatus: prior.runClubId ? 'draft' : undefined,
    updatedAt: new Date(),
  };

  const { stampCityRunStartsAtOnCreateData } = await import(
    '@/lib/city-run/stamp-city-run-write'
  );
  stampCityRunStartsAtOnCreateData(createData);

  const created = await prisma.city_runs.create({
    data: createData as Parameters<typeof prisma.city_runs.create>[0]["data"],
    select: {
      id: true,
      title: true,
      runDay: true,
      published: true,
      workflowStatus: true,
      runSeriesId: true,
      runClubId: true,
    },
  });

  return created;
}

/**
 * Product-first find-or-create: fill the next N weekly occurrence slots per runSeriesId lane.
 * Does not touch Company acq tables.
 */
export type AdvanceClubInstancesResult =
  | { skipped: true; reason: "auto_advance_disabled"; results: AdvanceResult[] }
  | { skipped: false; results: AdvanceResult[] };

export async function advanceClubInstances(opts: {
  runClubId: string;
  staffGeneratedId?: string | null;
  runSeriesIds?: string[];
  /** When true, new instances are APPROVED + published. Auto-advance always creates draft/unpublished. */
  publishLive?: boolean;
  horizonWeeks?: number;
}): Promise<AdvanceClubInstancesResult> {
  if (!isClubRunAutoAdvanceEnabled()) {
    return { skipped: true, reason: "auto_advance_disabled", results: [] };
  }

  const {
    runClubId,
    staffGeneratedId,
    publishLive = false,
    horizonWeeks = DEFAULT_ADVANCE_HORIZON_WEEKS,
  } = opts;
  const filterIds =
    Array.isArray(opts.runSeriesIds) && opts.runSeriesIds.length > 0
      ? new Set(opts.runSeriesIds.map(String))
      : null;

  const runs = await fetchClubSeriesRuns(runClubId);

  const bySeries = new Map<string, (typeof runs)[number][]>();
  for (const run of runs) {
    if (!run.runSeriesId) continue;
    if (filterIds && !filterIds.has(run.runSeriesId)) continue;
    const list = bySeries.get(run.runSeriesId) ?? [];
    list.push(run);
    bySeries.set(run.runSeriesId, list);
  }

  const results: AdvanceResult[] = [];

  for (const [runSeriesId, seriesRuns] of bySeries) {
    const timezone = seriesRuns.find((run) => run.timezone)?.timezone;
    if (!timezone) {
      results.push({
        runSeriesId,
        priorRunId: "",
        targetDateYmd: "",
        outcome: "error",
        error: "Canonical IANA timezone is required",
      });
      continue;
    }
    const today = todayKeyInTimezone(new Date(), timezone);
    const historical = seriesRuns.filter((run) => run.runDay < today);
    if (historical.length === 0) {
      continue;
    }

    historical.sort((a, b) => b.runDay.localeCompare(a.runDay));
    const latestPrior = historical[0];
    const futureOrToday = seriesRuns.filter((run) => run.runDay >= today);
    futureOrToday.sort((a, b) => b.runDay.localeCompare(a.runDay));

    let template: (typeof runs)[number] = futureOrToday[0] ?? latestPrior;
    const horizonDates = getHorizonTargetDatesFromPrior(
      latestPrior.runDay,
      horizonWeeks,
      today
    );
    const existingYmds = new Set(seriesRuns.map((run) => run.runDay));

    for (const targetYmd of horizonDates) {
      try {
        if (existingYmds.has(targetYmd)) {
          const existing = await findRunOnDate(runClubId, runSeriesId, targetYmd);
          results.push({
            runSeriesId,
            priorRunId: template.id,
            targetDateYmd: targetYmd,
            outcome: "found_existing",
            runId: existing?.id,
          });
          continue;
        }

        const created = await duplicateRunForward(
          template,
          targetYmd,
          staffGeneratedId,
          publishLive
        );
        existingYmds.add(targetYmd);

        const fullCreated = await prisma.city_runs.findUnique({
          where: { id: created.id },
          select: CLUB_RUN_SELECT,
        });
        if (fullCreated) {
          template = fullCreated;
        }

        results.push({
          runSeriesId,
          priorRunId: latestPrior.id,
          targetDateYmd: targetYmd,
          outcome: "created",
          runId: created.id,
        });
      } catch (error: unknown) {
        const err = error as { message?: string };
        results.push({
          runSeriesId,
          priorRunId: latestPrior.id,
          targetDateYmd: targetYmd,
          outcome: "error",
          error: err?.message || "Failed to advance instance",
        });
      }
    }
  }

  if (filterIds) {
    for (const seriesId of filterIds) {
      const seriesRuns = bySeries.get(seriesId) ?? [];
      const timezone = seriesRuns.find((run) => run.timezone)?.timezone;
      const today = timezone ? todayKeyInTimezone(new Date(), timezone) : null;
      const hasPrior = today != null && seriesRuns.some((run) => run.runDay < today);
      if (!hasPrior) {
        results.push({
          runSeriesId: seriesId,
          priorRunId: "",
          targetDateYmd: "",
          outcome: "skipped_no_prior",
        });
      }
    }
  }

  return { skipped: false, results };
}
