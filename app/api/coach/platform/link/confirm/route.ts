export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { verifyPlatformBearer } from '@/lib/coach/platform-coach-lanes';
import { confirmCoachPlatformLink } from '@/lib/coach/platform-link-challenge';

export async function POST(request: Request) {
  try {
    const auth = await verifyPlatformBearer(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }

    const body = (await request.json()) as { linkToken?: string };
    if (!body.linkToken?.trim()) {
      return NextResponse.json({ success: false, error: 'linkToken required' }, { status: 400 });
    }

    const result = await confirmCoachPlatformLink({
      coachFirebaseUid: auth.uid,
      linkToken: body.linkToken.trim(),
    });

    if (!result.ok) {
      return NextResponse.json({ success: false, error: result.error }, { status: result.status });
    }
    return NextResponse.json({
      success: true,
      readyToLink: result.readyToLink,
      confirmPreview: result.confirmPreview,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('POST /api/coach/platform/link/confirm', err);
    return NextResponse.json({ success: false, error: 'Server error', details: message }, { status: 500 });
  }
}