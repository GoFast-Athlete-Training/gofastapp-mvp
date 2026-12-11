export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { verifyPlatformBearer } from '@/lib/coach/platform-coach-lanes';
import { startCoachPlatformLink } from '@/lib/coach/platform-link-challenge';

export async function POST(request: Request) {
  try {
    const auth = await verifyPlatformBearer(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }

    const body = (await request.json().catch(() => ({}))) as { email?: string; phone?: string };
    const result = await startCoachPlatformLink({
      coachFirebaseUid: auth.uid,
      email: typeof body.email === 'string' ? body.email : undefined,
      phone: typeof body.phone === 'string' ? body.phone : undefined,
    });

    if (!result.ok) {
      return NextResponse.json({ success: false, error: result.error }, { status: result.status });
    }
    return NextResponse.json({ success: true, maskedEmail: result.maskedEmail });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('POST /api/coach/platform/link/start', err);
    return NextResponse.json({ success: false, error: 'Server error', details: message }, { status: 500 });
  }
}