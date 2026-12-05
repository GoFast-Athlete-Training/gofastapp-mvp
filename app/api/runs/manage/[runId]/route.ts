export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { assertRunManageAuth } from '@/lib/runmanage/require-run-manage-auth';
import {
  fieldsWhenSettingWorkflowStatus,
  type RunWorkflowStatus,
} from '@/lib/runInstanceApprovalPublish';
import {
  assertClubRunVerifiedForPublish,
  isClubReviewStatus,
} from '@/lib/club-run-club-review';
import type { ClubReviewStatus } from '@prisma/client';
import { attachRunBrandSnap, overlayMissingBrandDisplay } from '@/lib/runmanage/run-brand-stamp';
import { lookupProdBrandCatalog } from '@/lib/runmanage/prod-brand-catalog-lookup';
import {
  cityRunClubAssociationSelect,
  mapClubAssociationRow,
} from '@/lib/city-run/club-association';

const RUNTIME_COMMIT_SHA =
  process.env.VERCEL_GIT_COMMIT_SHA ||
  process.env.RENDER_GIT_COMMIT ||
  process.env.GITHUB_SHA ||
  process.env.COMMIT_SHA ||
  'unknown';

function getDbHost() {
  const databaseUrl = process.env.DATABASE_URL || '';
  try {
    return new URL(databaseUrl).hostname || 'unknown';
  } catch {
    return 'unparseable';
  }
}

function isMissingCityRunsColumn(error: any) {
  return (
    error?.code === 'P2022' &&
    typeof error?.message === 'string' &&
    error.message.includes('city_runs.')
  );
}

function isMissingRunClubsColumn(error: any) {
  return (
    error?.code === 'P2022' &&
    typeof error?.message === 'string' &&
    error.message.includes('run_clubs.')
  );
}

async function logCityRunsRuntimeDiagnostics(context: string) {
  try {
    const rows = (await prisma.$queryRawUnsafe(
      "SELECT column_name FROM information_schema.columns WHERE table_name='city_runs' AND column_name IN ('postRunActivity','stravaEventUrl','stravaText','webUrl','webText','igPostText','igPostGraphic','routeNeighborhood','runType','workoutDescription','directionsText') ORDER BY column_name"
    )) as Array<{ column_name: string }>;
    console.error(`[${context}] Runtime diagnostics`, {
      commitSha: RUNTIME_COMMIT_SHA,
      dbHost: getDbHost(),
      cityRunsColumns: rows.map((r) => r.column_name),
    });
  } catch (diagnosticError: any) {
    console.error(`[${context}] Failed runtime diagnostics`, {
      commitSha: RUNTIME_COMMIT_SHA,
      dbHost: getDbHost(),
      diagnosticError: diagnosticError?.message,
    });
  }
}

/**
 * GET /api/runs/manage/[runId]
 * 
 * Get CityRun details with RSVPs for management
 * CityRun is a universal run system - returns full details including all RSVPs
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ runId: string }> }
) {
  try {
    const auth = await assertRunManageAuth(request);
    if (auth instanceof NextResponse) return auth;

    const { runId } = await params;
    console.log('[GET /api/runs/manage/[runId]] Runtime info', {
      runId,
      commitSha: RUNTIME_COMMIT_SHA,
      dbHost: getDbHost(),
    });

    let run: any;
    try {
      run = await prisma.city_runs.findUnique({
        where: { id: runId },
        include: {
          route: {
            select: {
              id: true,
              name: true,
              stravaUrl: true,
              stravaMapUrl: true,
              mapImageUrl: true,
              routePhotos: true,
              routeNeighborhood: true,
              runType: true,
              distanceMiles: true,
              citySlug: true,
            },
          },
          runClub: {
            select: {
              id: true,
              slug: true,
              name: true,
              logoUrl: true,
              city: true,
              description: true,
              websiteUrl: true,
              instagramUrl: true,
              stravaUrl: true,
              runUrl: true,
              allRunsDescription: true,
            },
          },
          club_association: {
            select: cityRunClubAssociationSelect,
          },
          runSeries: {
            select: {
              id: true,
              slug: true,
              name: true,
              dayOfWeek: true,
              seriesPhotoUrl: true,
              seriesRunRawText: true,
            },
          },
          runStore: {
            select: {
              id: true,
              name: true,
              websiteUrl: true,
              logoUrl: true,
            },
          },
          race_registry: {
            select: { timezone: true },
          },
          plannedWorkout: {
            select: {
              id: true,
              title: true,
              workoutType: true,
              segments: {
                orderBy: { stepOrder: 'asc' as const },
                select: {
                  id: true,
                  stepOrder: true,
                  title: true,
                  durationType: true,
                  durationValue: true,
                  repeatCount: true,
                  notes: true,
                  recoveryDurationType: true,
                  recoveryDurationValue: true,
                },
              },
            },
          },
          city_run_rsvps: {
            include: {
              Athlete: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  email: true,
                },
              },
            },
            orderBy: {
              createdAt: 'desc',
            },
          },
        },
      });
    } catch (error: any) {
      if (!isMissingRunClubsColumn(error)) throw error;
      console.warn('[GET /api/runs/manage/[runId]] run_clubs column missing; retrying without run club URL fields');
      run = await prisma.city_runs.findUnique({
        where: { id: runId },
        include: {
          route: {
            select: {
              id: true,
              name: true,
              stravaUrl: true,
              stravaMapUrl: true,
              mapImageUrl: true,
              routePhotos: true,
              routeNeighborhood: true,
              runType: true,
              distanceMiles: true,
              citySlug: true,
            },
          },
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
          race_registry: {
            select: { timezone: true },
          },
          plannedWorkout: {
            select: {
              id: true,
              title: true,
              workoutType: true,
              segments: {
                orderBy: { stepOrder: 'asc' as const },
                select: {
                  id: true,
                  stepOrder: true,
                  title: true,
                  durationType: true,
                  durationValue: true,
                  repeatCount: true,
                  notes: true,
                  recoveryDurationType: true,
                  recoveryDurationValue: true,
                },
              },
            },
          },
          city_run_rsvps: {
            include: {
              Athlete: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  email: true,
                },
              },
            },
            orderBy: {
              createdAt: 'desc',
            },
          },
        },
      });
    }

    if (!run) {
      return NextResponse.json({ error: 'CityRun not found' }, { status: 404 });
    }

    const catalog = await lookupProdBrandCatalog(run.runBrandId);
    return NextResponse.json({
      success: true,
      run: attachRunBrandSnap(
        overlayMissingBrandDisplay(
          {
            ...run,
            clubAssociation: run.club_association
              ? mapClubAssociationRow(run.club_association)
              : null,
            routePhotos: Array.isArray(run.routePhotos) ? run.routePhotos : null,
            rsvps: run.city_run_rsvps,
          },
          catalog,
        ),
      ),
    });
  } catch (error: any) {
    if (isMissingCityRunsColumn(error)) {
      await logCityRunsRuntimeDiagnostics('GET /api/runs/manage/[runId]');
    }
    console.error('Error fetching CityRun for management:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch CityRun', details: error?.message },
      { status: 500 }
    );
  }
}

const VALID_WORKFLOW_STATUSES = ['DEVELOP', 'PENDING', 'SUBMITTED', 'APPROVED'] as const;

/**
 * PATCH /api/runs/manage/[runId]
 * Update run workflow status (DEVELOP -> PENDING -> SUBMITTED -> APPROVED). Used by GoFastCompany workflow flow.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ runId: string }> }
) {
  try {
    const auth = await assertRunManageAuth(request);
    if (auth instanceof NextResponse) return auth;

    const { runId } = await params;
    const body = await request.json();
    const { workflowStatus, staffNotes, clubReviewStatus } = body as {
      workflowStatus?: string;
      staffNotes?: string | null;
      clubReviewStatus?: string;
    };

    const hasWorkflow =
      workflowStatus != null && VALID_WORKFLOW_STATUSES.includes(workflowStatus as RunWorkflowStatus);
    const hasClubReview =
      clubReviewStatus != null && isClubReviewStatus(String(clubReviewStatus));

    if (!hasWorkflow && !hasClubReview) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Provide workflowStatus (DEVELOP, PENDING, SUBMITTED, APPROVED) and/or clubReviewStatus (draft, pending_club_review, verified)',
        },
        { status: 400 }
      );
    }

    const run = await prisma.city_runs.findUnique({
      where: { id: runId },
      select: { id: true, workflowStatus: true, cityRunType: true, clubReviewStatus: true },
    });

    if (!run) {
      return NextResponse.json({ success: false, error: 'CityRun not found' }, { status: 404 });
    }

    const updateData: {
      workflowStatus?: RunWorkflowStatus;
      clubReviewStatus?: ClubReviewStatus;
      updatedAt: Date;
      published?: boolean;
      staffNotes?: string | null;
    } = {
      updatedAt: new Date(),
    };

    if (hasWorkflow) {
      const status = workflowStatus as RunWorkflowStatus;
      const coupled = fieldsWhenSettingWorkflowStatus(status);
      if (coupled.published === true) {
        const gate = assertClubRunVerifiedForPublish({
          cityRunType: run.cityRunType,
          clubReviewStatus: hasClubReview
            ? (clubReviewStatus as ClubReviewStatus)
            : run.clubReviewStatus,
        });
        if (!gate.ok) {
          return NextResponse.json({ success: false, error: gate.error }, { status: 400 });
        }
      }
      updateData.workflowStatus = coupled.workflowStatus;
      if (coupled.published !== undefined) {
        updateData.published = coupled.published;
      }
    }

    if (hasClubReview) {
      updateData.clubReviewStatus = clubReviewStatus as ClubReviewStatus;
    }

    if (staffNotes !== undefined) {
      updateData.staffNotes = staffNotes === null || staffNotes === '' ? null : String(staffNotes).trim();
    }

    let updated: any;
    try {
      updated = await prisma.city_runs.update({
        where: { id: runId },
        data: updateData,
        include: {
          runClub: {
            select: {
              id: true,
              slug: true,
              name: true,
              logoUrl: true,
              city: true,
              description: true,
              websiteUrl: true,
              instagramUrl: true,
              stravaUrl: true,
            },
          },
          runStore: {
            select: {
              id: true,
              name: true,
              websiteUrl: true,
              logoUrl: true,
            },
          },
        },
      });
    } catch (error: any) {
      if (!isMissingRunClubsColumn(error)) throw error;
      console.warn('[PATCH /api/runs/manage/[runId]] run_clubs column missing; retrying without run club URL fields');
      updated = await prisma.city_runs.update({
        where: { id: runId },
        data: updateData,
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
    }

    let message = 'Run status updated';
    if (hasClubReview && !hasWorkflow) {
      message =
        clubReviewStatus === 'pending_club_review'
          ? 'Run marked with club for review'
          : clubReviewStatus === 'verified'
            ? 'Run marked club-verified'
            : 'Club review reset to draft';
    } else if (hasWorkflow) {
      message =
        workflowStatus === 'SUBMITTED'
          ? 'Run submitted for approval'
          : workflowStatus === 'APPROVED'
            ? 'Run approved'
            : workflowStatus === 'PENDING'
              ? 'Run moved to pending'
              : workflowStatus === 'DEVELOP'
                ? 'Run restaged to develop'
                : message;
    }

    return NextResponse.json({
      success: true,
      run: attachRunBrandSnap(updated),
      message,
    });
  } catch (error: any) {
    console.error('Error updating run workflow status:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to update run', details: error?.message },
      { status: 500 }
    );
  }
}
