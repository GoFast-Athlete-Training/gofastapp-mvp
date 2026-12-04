export const dynamic = 'force-dynamic';

import { attachRunBrandSnap } from '@/lib/runmanage/run-brand-stamp';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { assertRunManageAuth } from '@/lib/runmanage/require-run-manage-auth';
import {
  cityRunClubAssociationSelect,
  mapClubAssociationRow,
} from '@/lib/city-run/club-association';
import { addCalendarDays, dateKeyFromDate } from '@/lib/calendar-date';
import { isCityRunPast } from '@/lib/city-run-clock';

function isMissingPostRunActivityColumn(error: any) {
  return (
    error?.code === 'P2022' &&
    typeof error?.message === 'string' &&
    error.message.includes('city_runs.postRunActivity')
  );
}

/**
 * GET /api/runs/manage
 * 
 * List all CityRuns for management (templates + instances)
 * CityRun is a universal run system - this endpoint returns all CityRuns
 * Supports filtering by runType
 * 
 * Query params:
 * - workflowStatus: DEVELOP | PENDING | SUBMITTED | APPROVED
 * - pastOnly: "true" = only runs with startDate before today (for adding photos, etc.)
 * - upcomingOnly: default "true"; "false" = return all runs (no date filter)
 * - runClubId: filter to runs for this run_clubs.id (when set, no default date filter unless pastOnly/upcomingOnly)
 * - runType: track | trail | neighborhood | park
 */
const manageRunSelect = {
  id: true,
  slug: true,
  title: true,
  citySlug: true,
  regionSlug: true,
  dayOfWeek: true,
  runDay: true,
  runClubId: true,
  runSeriesId: true,
  athleteGeneratedId: true,
  cityRunType: true,
  runBrandId: true,
  runBrandName: true,
  runBrandLogoUrl: true,
  runBrandWebsiteUrl: true,
  runBrandInstagramHandle: true,
  runStoreId: true,
  partnerExtras: true,
  raceRegistryId: true,
  race_registry: { select: { timezone: true } },
  meetUpPoint: true,
  meetUpStreetAddress: true,
  meetUpCity: true,
  meetUpState: true,
  meetUpZip: true,
  meetUpLat: true,
  meetUpLng: true,
  startTimeHour: true,
  startTimeMinute: true,
  startTimePeriod: true,
  timezone: true,
  totalMiles: true,
  pace: true,
  description: true,
  stravaMapUrl: true,
  workflowStatus: true,
  published: true,
  postRunActivity: true,
  routeNeighborhood: true,
  runType: true,
  plannedWorkoutId: true,
  workoutDescription: true,
  routePhotos: true,
  mapImageUrl: true,
  staffNotes: true,
  createdAt: true,
  updatedAt: true,
  runClub: {
    select: {
      id: true,
      slug: true,
      name: true,
      logoUrl: true,
      city: true,
    },
  },
  club_association: {
    select: cityRunClubAssociationSelect,
  },
  _count: {
    select: {
      city_run_rsvps: {
        where: {
          status: 'going',
        },
      },
    },
  },
} as const;

export async function GET(request: NextRequest) {
  try {
    const auth = await assertRunManageAuth(request);
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const workflowStatus = searchParams.get('workflowStatus');
    const pastOnly = searchParams.get('pastOnly') === 'true';
    const upcomingOnly = searchParams.get('upcomingOnly') !== 'false';
    const runClubIdFilter = searchParams.get('runClubId')?.trim();
    const runTypeFilter = searchParams.get('runType')?.trim().toLowerCase();
    const regionSlugFilter =
      searchParams.get('regionSlug')?.trim() || searchParams.get('region')?.trim() || null;
    const citySlugFilter =
      searchParams.get('citySlug')?.trim() || searchParams.get('city')?.trim() || null;

    const where: any = {};
    if (regionSlugFilter) {
      where.regionSlug = regionSlugFilter;
    }
    if (citySlugFilter) {
      where.citySlug = citySlugFilter;
    }
    if (workflowStatus && ['DEVELOP', 'PENDING', 'SUBMITTED', 'APPROVED'].includes(workflowStatus)) {
      where.workflowStatus = workflowStatus;
    }
    if (runClubIdFilter) {
      where.OR = [
        { runClubId: runClubIdFilter },
        { club_association: { runClubId: runClubIdFilter } },
      ];
    }
    if (runTypeFilter && ['track', 'trail', 'neighborhood', 'park'].includes(runTypeFilter)) {
      where.runType = runTypeFilter;
    }
    const now = new Date();
    const today = dateKeyFromDate(now);
    const weekStartYmd = searchParams.get("weekStart")?.trim();
    const weekEndExclusiveYmd = searchParams.get("weekEndExclusive")?.trim();
    if (weekStartYmd && weekEndExclusiveYmd) {
      where.runDay = {
        gte: weekStartYmd,
        lt: weekEndExclusiveYmd,
      };
    } else if (pastOnly) {
      where.runDay = { lt: addCalendarDays(today, 2) };
    } else if (upcomingOnly) {
      where.runDay = { gte: addCalendarDays(today, -1) };
    }

    let runs: any[];
    try {
      runs = await prisma.city_runs.findMany({
        where,
        select: manageRunSelect,
        orderBy: [{ runDay: 'desc' }, { createdAt: 'desc' }],
      });
    } catch (error: any) {
      if (!isMissingPostRunActivityColumn(error)) throw error;
      console.warn('[GET /api/runs/manage] postRunActivity missing; retrying without it');
      const { postRunActivity: _drop, ...selectWithoutPostRun } = manageRunSelect;
      runs = await prisma.city_runs.findMany({
        where,
        select: selectWithoutPostRun,
        orderBy: [{ runDay: 'desc' }, { createdAt: 'desc' }],
      });
    }

    // Transform to include rsvpCount
    const lifecycleFilteredRuns = runs.filter((run) => {
      if (!pastOnly && !upcomingOnly) return true;
      const timezone = run.race_registry?.timezone ?? run.timezone;
      if (!timezone) return false;
      const past = isCityRunPast({
        runDay: run.runDay,
        timezone,
        startTimeHour: run.startTimeHour,
        startTimeMinute: run.startTimeMinute,
        startTimePeriod: run.startTimePeriod,
      }, now.getTime());
      return pastOnly ? past : !past;
    });
    const runsWithCounts = lifecycleFilteredRuns.map((run) =>
      attachRunBrandSnap({
        ...run,
        timezone: run.race_registry?.timezone ?? run.timezone,
        clubAssociation: run.club_association
          ? mapClubAssociationRow(run.club_association)
          : null,
        rsvpCount: run._count.city_run_rsvps,
      }),
    );

    return NextResponse.json({
      success: true,
      runs: runsWithCounts,
    });
  } catch (error: any) {
    console.error('Error fetching CityRuns for management:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch CityRuns', details: error?.message },
      { status: 500 }
    );
  }
}
