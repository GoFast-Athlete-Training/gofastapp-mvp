export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { requireAthleteFromBearer } from '@/lib/training/require-athlete';
import { hydrateCrew } from '@/lib/domain-runcrew';
import { maybeStampCityRunStartsAtOnUpdate } from '@/lib/city-run/stamp-city-run-write';

// PUT /api/runcrew/[id]/runs/[runId] - Update a run
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string; runId: string }> }
) {
  try {
    const { id, runId } = await params;
    if (!id || !runId) {
      return NextResponse.json({ error: 'Missing crew id or run id' }, { status: 400 });
    }

    let body: any = {};
    try {
      body = await request.json();
    } catch {}

    const auth = await requireAthleteFromBearer(request);
    if ('error' in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { athlete } = auth;

    // Verify user is a member and has permission
    let crew;
    try {
      crew = await hydrateCrew(id);
    } catch (err) {
      console.error('Prisma error:', err);
      return NextResponse.json({ error: 'DB error' }, { status: 500 });
    }

    if (!crew) {
      return NextResponse.json({ error: 'Crew not found' }, { status: 404 });
    }

    const membership = crew.membershipsBox?.memberships?.find(
      (m: any) => m.athleteId === athlete.id
    );
    if (!membership || (membership.role !== 'admin' && membership.role !== 'manager')) {
      return NextResponse.json({ error: 'Forbidden - Admin or manager only' }, { status: 403 });
    }

    // Verify run exists and belongs to this crew
    const run = crew.runsBox?.runs?.find((r: any) => r.id === runId);
    if (!run) {
      return NextResponse.json({ error: 'Run not found' }, { status: 404 });
    }

    // Build update data
    const { prisma } = await import('@/lib/prisma');
    const updateData: any = {};

    if (body.title !== undefined) {
      updateData.title = body.title.trim();
    }
    if (body.runDay !== undefined) {
      updateData.runDay = body.runDay;
    }
    if (body.timezone !== undefined) {
      updateData.timezone = body.timezone;
    }
    if (body.startTimeHour !== undefined) {
      updateData.startTimeHour = body.startTimeHour ? parseInt(body.startTimeHour, 10) : null;
    }
    if (body.startTimeMinute !== undefined) {
      updateData.startTimeMinute = body.startTimeMinute ? parseInt(body.startTimeMinute, 10) : null;
    }
    if (body.startTimePeriod !== undefined) {
      updateData.startTimePeriod = body.startTimePeriod?.trim() || null;
    }
    if (body.meetUpPoint !== undefined) {
      updateData.meetUpPoint = body.meetUpPoint.trim();
    }
    if (body.meetUpStreetAddress !== undefined) {
      updateData.meetUpStreetAddress = body.meetUpStreetAddress?.trim() || null;
    }
    if (body.meetUpPlaceId !== undefined) {
      updateData.meetUpPlaceId = body.meetUpPlaceId?.trim() || null;
    }
    if (body.meetUpLat !== undefined) {
      updateData.meetUpLat = body.meetUpLat ? parseFloat(body.meetUpLat) : null;
    }
    if (body.meetUpLng !== undefined) {
      updateData.meetUpLng = body.meetUpLng ? parseFloat(body.meetUpLng) : null;
    }
    if (body.totalMiles !== undefined) {
      updateData.totalMiles = body.totalMiles ? parseFloat(body.totalMiles) : null;
    }
    if (body.pace !== undefined) {
      updateData.pace = body.pace?.trim() || null;
    }
    if (body.stravaMapUrl !== undefined) {
      updateData.stravaMapUrl = body.stravaMapUrl?.trim() || null;
    }
    if (body.description !== undefined) {
      updateData.description = body.description?.trim() || null;
    }

    // Update the run — preserve RUN_CREW type for crew-owned runs
    if (Object.keys(updateData).length > 0) {
      maybeStampCityRunStartsAtOnUpdate(updateData, {
        runDay: run.runDay,
        timezone: run.timezone,
        startTimeHour: run.startTimeHour,
        startTimeMinute: run.startTimeMinute,
        startTimePeriod: run.startTimePeriod,
      });
      const updated = await prisma.city_runs.update({
        where: { id: runId },
        data: {
          ...updateData,
          cityRunType: 'RUN_CREW',
        },
        include: {
          city_run_rsvps: {
            include: {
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
      });

      return NextResponse.json({ success: true, run: updated });
    }

    return NextResponse.json({ success: true, run });
  } catch (err) {
    console.error('Error updating run:', err);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}

// DELETE /api/runcrew/[id]/runs/[runId] - Delete a run
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; runId: string }> }
) {
  try {
    const { id, runId } = await params;
    if (!id || !runId) {
      return NextResponse.json({ error: 'Missing crew id or run id' }, { status: 400 });
    }

    const auth = await requireAthleteFromBearer(request);
    if ('error' in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { athlete } = auth;

    // Verify user is a member and has permission
    let crew;
    try {
      crew = await hydrateCrew(id);
    } catch (err) {
      console.error('Prisma error:', err);
      return NextResponse.json({ error: 'DB error' }, { status: 500 });
    }

    if (!crew) {
      return NextResponse.json({ error: 'Crew not found' }, { status: 404 });
    }

    const membership = crew.membershipsBox?.memberships?.find(
      (m: any) => m.athleteId === athlete.id
    );
    if (!membership || (membership.role !== 'admin' && membership.role !== 'manager')) {
      return NextResponse.json({ error: 'Forbidden - Admin or manager only' }, { status: 403 });
    }

    // Verify run exists and belongs to this crew
    const run = crew.runsBox?.runs?.find((r: any) => r.id === runId);
    if (!run) {
      return NextResponse.json({ error: 'Run not found' }, { status: 404 });
    }

    // Delete the run (cascade will delete RSVPs)
    const { prisma } = await import('@/lib/prisma');
    await prisma.city_runs.delete({
      where: { id: runId },
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Error deleting run:', err);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}

