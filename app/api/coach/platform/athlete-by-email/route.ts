export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { athleteDisplayName } from '@/lib/coach/athlete-link-display';
import { verifyPlatformBearer } from '@/lib/coach/platform-coach-lanes';

/**
 * GET /api/coach/platform/athlete-by-email?email=
 * Coach Platform proxy read — Firebase Bearer only. Exact email match, minimal select.
 */
export async function GET(request: NextRequest) {
  const auth = await verifyPlatformBearer(request);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  const raw = request.nextUrl.searchParams.get('email')?.trim();
  if (!raw) {
    return NextResponse.json({ success: false, error: 'email query required' }, { status: 400 });
  }
  const email = raw.toLowerCase();

  const matches = await prisma.athlete.findMany({
    where: { email: { equals: email, mode: 'insensitive' } },
    select: {
      id: true,
      firebaseId: true,
      firstName: true,
      lastName: true,
      gofastHandle: true,
    },
    take: 2,
  });

  if (matches.length === 0) {
    return NextResponse.json({ success: false, error: 'not_found' }, { status: 404 });
  }
  if (matches.length > 1) {
    return NextResponse.json(
      { success: false, error: 'ambiguous_email', count: matches.length },
      { status: 409 }
    );
  }

  return NextResponse.json({
    success: true,
    athlete: {
      id: matches[0].id,
      firebaseId: matches[0].firebaseId,
      displayName: athleteDisplayName(matches[0]),
    },
  });
}