export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { assertRunManageAuth } from '@/lib/runmanage/require-run-manage-auth';
import { bulkDataWhenPublishing } from '@/lib/runInstanceApprovalPublish';
import { assertClubRunVerifiedForPublish } from '@/lib/club-run-club-review';
import { resolveShakeoutPublishTimezone } from '@/lib/city-run/shakeout-scheduling';

type BlockedRow = { runId: string; error: string };

/**
 * POST /api/runs/manage/bulk-publish
 *
 * Publish run instances live (sets published: true and workflowStatus: APPROVED).
 * Body: { runIds: string[], raceRegistryId?: string, scope?: "race_shakeout" }
 *
 * When scope is race_shakeout, raceRegistryId is required; only matching hub shakeouts publish.
 * Partial success: blocked runs are listed; others still publish.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await assertRunManageAuth(request);
    if (auth instanceof NextResponse) return auth;

    const body = await request.json();
    const runIds = Array.isArray(body.runIds) ? body.runIds.map(String) : [];
    const raceRegistryId =
      typeof body.raceRegistryId === 'string' ? body.raceRegistryId.trim() : '';
    const scope = body.scope === 'race_shakeout' ? 'race_shakeout' : null;

    if (runIds.length === 0) {
      return NextResponse.json(
        { success: false, error: 'runIds must be a non-empty array' },
        { status: 400 }
      );
    }

    if (scope === 'race_shakeout' && !raceRegistryId) {
      return NextResponse.json(
        { success: false, error: 'raceRegistryId required for race_shakeout bulk publish' },
        { status: 400 }
      );
    }

    const where =
      scope === 'race_shakeout'
        ? {
            id: { in: runIds },
            raceRegistryId,
            cityRunType: 'RACE_SHAKEOUT' as const,
          }
        : { id: { in: runIds } };

    const targets = await prisma.city_runs.findMany({
      where,
      select: {
        id: true,
        cityRunType: true,
        clubReviewStatus: true,
        published: true,
        workflowStatus: true,
        timezone: true,
        race_registry: { select: { timezone: true } },
      },
    });

    const foundIds = new Set(targets.map((r) => r.id));
    const blocked: BlockedRow[] = [];
    for (const id of runIds) {
      if (!foundIds.has(id)) {
        blocked.push({
          runId: id,
          error:
            scope === 'race_shakeout'
              ? 'Shakeout not found for this race hub'
              : 'Run not found',
        });
      }
    }

    const publishableIds: string[] = [];
    const timezoneSeeds = new Map<string, string>();

    for (const run of targets) {
      const clubGate = assertClubRunVerifiedForPublish(run);
      if (!clubGate.ok) {
        blocked.push({ runId: run.id, error: clubGate.error });
        continue;
      }

      if (run.cityRunType === 'RACE_SHAKEOUT') {
        const tz = resolveShakeoutPublishTimezone({
          runTimezone: run.timezone,
          raceRegistryTimezone: run.race_registry?.timezone,
        });
        if (!tz.ok) {
          blocked.push({ runId: run.id, error: tz.error });
          continue;
        }
        if (tz.seedTimezone) {
          timezoneSeeds.set(run.id, tz.seedTimezone);
        }
      }

      const needsPublish =
        !run.published || (run.workflowStatus != null && run.workflowStatus !== 'APPROVED');
      if (needsPublish) {
        publishableIds.push(run.id);
      }
    }

    let published = 0;
    if (publishableIds.length > 0) {
      for (const [runId, tz] of timezoneSeeds) {
        if (!publishableIds.includes(runId)) continue;
        await prisma.city_runs.update({
          where: { id: runId },
          data: { timezone: tz, updatedAt: new Date() },
        });
      }

      const result = await prisma.city_runs.updateMany({
        where: {
          id: { in: publishableIds },
          OR: [{ published: false }, { workflowStatus: { not: 'APPROVED' } }],
        },
        data: bulkDataWhenPublishing(),
      });
      published = result.count;
    }

    return NextResponse.json({
      success: true,
      published,
      blocked,
      blockedRunIds: blocked.map((b) => b.runId),
      message:
        blocked.length > 0
          ? `Published ${published} run instance(s); ${blocked.length} blocked`
          : `Published ${published} run instance(s)`,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error bulk publishing runs:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to bulk publish runs',
        details: message,
      },
      { status: 500 }
    );
  }
}