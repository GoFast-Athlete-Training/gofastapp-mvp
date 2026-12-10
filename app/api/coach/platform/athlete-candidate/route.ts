export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  platformAthleteLinkPreviewSelect,
  toPublicAthleteLinkPreview,
  verifyPlatformBearer,
} from '@/lib/coach/platform-coach-lanes';

/**
 * GET /api/coach/platform/athlete-candidate
 * Coach Platform — existing Prod athlete for this Firebase UID (read-only).
 */
export async function GET(request: Request) {
  try {
    const auth = await verifyPlatformBearer(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }

    const athlete = await prisma.athlete.findUnique({
      where: { firebaseId: auth.uid },
      select: platformAthleteLinkPreviewSelect,
    });

    return NextResponse.json({
      success: true,
      athlete: toPublicAthleteLinkPreview(athlete),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('GET /api/coach/platform/athlete-candidate', err);
    return NextResponse.json({ success: false, error: 'Server error', details: message }, { status: 500 });
  }
}