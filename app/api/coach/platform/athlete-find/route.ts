export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  platformAthleteLinkPreviewSelect,
  toPublicAthleteLinkPreview,
  verifyPlatformBearer,
} from '@/lib/coach/platform-coach-lanes';

/**
 * GET /api/coach/platform/athlete-find?email=&handle=
 * Find athlete by email or handle; linkable only when firebaseId matches Bearer UID.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await verifyPlatformBearer(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }

    const email = request.nextUrl.searchParams.get('email')?.trim().toLowerCase();
    const handle = request.nextUrl.searchParams.get('handle')?.trim();

    if (!email && !handle) {
      return NextResponse.json(
        { success: false, error: 'email or handle query required' },
        { status: 400 }
      );
    }

    const athlete = await prisma.athlete.findFirst({
      where: email
        ? { email: { equals: email, mode: 'insensitive' } }
        : { gofastHandle: { equals: handle!, mode: 'insensitive' } },
      select: platformAthleteLinkPreviewSelect,
    });

    if (!athlete) {
      return NextResponse.json({ success: false, error: 'Athlete not found' }, { status: 404 });
    }

    const linkable = Boolean(athlete.firebaseId && athlete.firebaseId === auth.uid);
    const preview = toPublicAthleteLinkPreview(athlete);

    return NextResponse.json({
      success: true,
      athlete: preview,
      linkable,
      ...(linkable
        ? {}
        : {
            message:
              'This GoFast account belongs to a different login. Sign in with the same account you use in the athlete app.',
          }),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('GET /api/coach/platform/athlete-find', err);
    return NextResponse.json({ success: false, error: 'Server error', details: message }, { status: 500 });
  }
}