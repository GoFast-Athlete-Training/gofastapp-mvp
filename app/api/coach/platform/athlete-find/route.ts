export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';

/** Retired — use POST /api/coach/platform/link/start (OTP email). */
export async function GET() {
  return NextResponse.json(
    { success: false, error: 'Retired. Use coach platform link/start with email verification.' },
    { status: 410 }
  );
}