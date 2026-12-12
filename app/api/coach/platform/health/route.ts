export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { verifyPlatformBearer } from '@/lib/coach/platform-coach-lanes';

/**
 * GET /api/coach/platform/health
 * Coach Platform reachability + Firebase project id (no secrets).
 */
export async function GET(request: Request) {
  const auth = await verifyPlatformBearer(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  return NextResponse.json({
    ok: true,
    firebaseProjectId: process.env.FIREBASE_PROJECT_ID ?? process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? null,
  });
}