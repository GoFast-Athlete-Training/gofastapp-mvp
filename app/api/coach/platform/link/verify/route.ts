export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { verifyPlatformBearer } from '@/lib/coach/platform-coach-lanes';
import { verifyCoachPlatformLinkCode } from '@/lib/coach/platform-link-challenge';

export async function POST(request: Request) {
  try {
    const auth = await verifyPlatformBearer(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }

    const body = (await request.json()) as {
      email?: string;
      phone?: string;
      code?: string;
    };
    if (!body.code?.trim()) {
      return NextResponse.json({ success: false, error: 'code required' }, { status: 400 });
    }

    const result = await verifyCoachPlatformLinkCode({
      coachFirebaseUid: auth.uid,
      email: typeof body.email === 'string' ? body.email : undefined,
      phone: typeof body.phone === 'string' ? body.phone : undefined,
      code: body.code,
    });

    if (!result.ok) {
      return NextResponse.json({ success: false, error: result.error }, { status: result.status });
    }
    return NextResponse.json({
      success: true,
      linkToken: result.linkToken,
      confirmPreview: result.confirmPreview,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('POST /api/coach/platform/link/verify', err);
    return NextResponse.json({ success: false, error: 'Server error', details: message }, { status: 500 });
  }
}