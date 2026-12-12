export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { athleteDisplayName } from '@/lib/coach/athlete-link-display';
import { verifyPlatformBearer } from '@/lib/coach/platform-coach-lanes';

/**
 * GET /api/coach/platform/athlete-by-firebase
 * Coach Platform — Bearer uid → Athlete.firebaseId (minimal select).
 */
export async function GET(request: Request) {
  const auth = await verifyPlatformBearer(request);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  const athlete = await prisma.athlete.findUnique({
    where: { firebaseId: auth.uid },
    select: {
      id: true,
      firebaseId: true,
      firstName: true,
      lastName: true,
      gofastHandle: true,
    },
  });

  if (!athlete) {
    return NextResponse.json({ success: false, error: 'not_found' }, { status: 404 });
  }

  return NextResponse.json({
    success: true,
    athlete: {
      id: athlete.id,
      firebaseId: athlete.firebaseId,
      displayName: athleteDisplayName(athlete),
    },
  });
}