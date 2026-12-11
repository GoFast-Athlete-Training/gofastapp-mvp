export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { verifyPlatformBearer } from '@/lib/coach/platform-coach-lanes';
import { beginFastPathLinkPreview } from '@/lib/coach/platform-link-challenge';

/** Firebase UID already matches athlete — skip OTP; still requires confirm + link. */
export async function POST(request: Request) {
  try {
    const auth = await verifyPlatformBearer(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }

    const result = await beginFastPathLinkPreview(auth.uid);
    if (!result.ok) {
      return NextResponse.json({ success: false, error: result.error }, { status: result.status });
    }
    return NextResponse.json({
      success: true,
      linkToken: result.linkToken,
      confirmPreview: result.confirmPreview,
      fastPath: true,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('POST /api/coach/platform/link/fast-path/preview', err);
    return NextResponse.json({ success: false, error: 'Server error', details: message }, { status: 500 });
  }
}