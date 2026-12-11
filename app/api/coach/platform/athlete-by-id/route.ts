export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { athleteDisplayName } from '@/lib/coach/athlete-link-display';
import { verifyPlatformBearer } from '@/lib/coach/platform-coach-lanes';

/**
 * GET /api/coach/platform/athlete-by-id?id=
 * Same-id linked check — minimal select for platform Coach.id === Athlete.id.
 */
export async function GET(request: NextRequest) {
  const auth = await verifyPlatformBearer(request);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  const id = request.nextUrl.searchParams.get('id')?.trim();
  if (!id) {
    return NextResponse.json({ success: false, error: 'id query required' }, { status: 400 });
  }

  const athlete = await prisma.athlete.findUnique({
    where: { id },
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
      ...athlete,
      displayName: athleteDisplayName(athlete),
    },
  });
}