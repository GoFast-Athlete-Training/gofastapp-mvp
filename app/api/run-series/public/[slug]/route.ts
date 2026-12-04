export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { resolveSeriesOccurrenceFields } from '@/lib/city-run/resolve-series-occurrence-fields';
import { addCalendarDays, dateKeyFromDate } from '@/lib/calendar-date';
import { isCityRunPast } from '@/lib/city-run-clock';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders });
}

/**
 * GET /api/run-series/public/[slug]
 *
 * Public (no auth) endpoint for the /goseries/[slug] page.
 * Returns the run_series + next upcoming city_run + upcoming run list.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;

    const series = await prisma.run_series.findUnique({
      where: { slug },
      include: {
        runClub: {
          select: {
            id: true,
            slug: true,
            name: true,
            logoUrl: true,
            city: true,
          },
        },
      },
    });

    if (!series) {
      return NextResponse.json(
        { success: false, error: 'Series not found' },
        { status: 404, headers: corsHeaders }
      );
    }

    const now = new Date();
    const fromDay = addCalendarDays(dateKeyFromDate(now), -1);

    const runCandidates = await prisma.city_runs.findMany({
      where: {
        runSeriesId: series.id,
        runDay: { gte: fromDay },
        workflowStatus: { in: ['PENDING', 'SUBMITTED', 'APPROVED'] },
      },
      orderBy: { runDay: 'asc' },
      take: 20,
      select: {
        id: true,
        title: true,
        runDay: true,
        meetUpPoint: true,
        meetUpStreetAddress: true,
        meetUpCity: true,
        meetUpState: true,
        startTimeHour: true,
        startTimeMinute: true,
        startTimePeriod: true,
        timezone: true,
        workflowStatus: true,
        _count: { select: { city_run_rsvps: true } },
      },
    });
    const upcomingRunCandidates = runCandidates.filter(
      (run) =>
        run.timezone &&
        !isCityRunPast({
          runDay: run.runDay,
          timezone: run.timezone,
          startTimeHour: run.startTimeHour,
          startTimeMinute: run.startTimeMinute,
          startTimePeriod: run.startTimePeriod,
        }, now.getTime())
    );
    const nextRun = upcomingRunCandidates[0] ?? null;

    const upcomingRuns = upcomingRunCandidates.slice(0, 5);

    const resolvedForNext = nextRun
      ? resolveSeriesOccurrenceFields({
          occurrenceMeetUpPoint: nextRun.meetUpPoint,
          seriesMeetUpPoint: series.meetUpPoint,
          occurrenceStartTimeHour: nextRun.startTimeHour,
          occurrenceStartTimeMinute: nextRun.startTimeMinute,
          occurrenceStartTimePeriod: nextRun.startTimePeriod,
          seriesStartTimeHour: series.startTimeHour,
          seriesStartTimeMinute: series.startTimeMinute,
          seriesStartTimePeriod: series.startTimePeriod,
          occurrenceDescription: null,
          seriesDescription: series.description,
        })
      : null;

    const payload = {
      id: series.id,
      slug: series.slug,
      name: series.name,
      description: series.description,
      dayOfWeek: series.dayOfWeek,
      citySlug: series.citySlug,
      meetUpPoint: resolvedForNext?.meetUpPoint ?? series.meetUpPoint,
      meetUpPointSource: resolvedForNext?.meetUpPointSource ?? null,
      meetUpStreetAddress: series.meetUpStreetAddress,
      meetUpCity: series.meetUpCity,
      meetUpState: series.meetUpState,
      meetUpPlaceId: series.meetUpPlaceId,
      meetUpLat: series.meetUpLat,
      meetUpLng: series.meetUpLng,
      startTimeHour: resolvedForNext?.startTimeHour ?? series.startTimeHour,
      startTimeMinute: resolvedForNext?.startTimeMinute ?? series.startTimeMinute,
      startTimePeriod: resolvedForNext?.startTimePeriod ?? series.startTimePeriod,
      scheduleSource: resolvedForNext?.scheduleSource ?? null,
      startDate: series.startDate?.toISOString() ?? null,
      endDate: series.endDate?.toISOString() ?? null,
      runClub: series.runClub,
      nextRun: nextRun
        ? {
            id: nextRun.id,
            title: nextRun.title,
            runDay: nextRun.runDay,
            meetUpPoint: nextRun.meetUpPoint,
            meetUpStreetAddress: nextRun.meetUpStreetAddress,
            meetUpCity: nextRun.meetUpCity,
            meetUpState: nextRun.meetUpState,
            startTimeHour: nextRun.startTimeHour,
            startTimeMinute: nextRun.startTimeMinute,
            startTimePeriod: nextRun.startTimePeriod,
            rsvpCount: nextRun._count.city_run_rsvps,
          }
        : null,
      upcomingRuns: upcomingRuns.map((r) => ({
        id: r.id,
        title: r.title,
        runDay: r.runDay,
        rsvpCount: r._count.city_run_rsvps,
      })),
    };

    return NextResponse.json(
      { success: true, series: payload },
      { headers: corsHeaders }
    );
  } catch (error: any) {
    console.error('[GET /api/run-series/public/[slug]] Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch series', details: error?.message },
      { status: 500, headers: corsHeaders }
    );
  }
}
