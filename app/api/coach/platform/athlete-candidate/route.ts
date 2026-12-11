export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';

/** Retired from Settings UI — use link/start + OTP or link/fast-path/preview. */
export async function GET() {
  return NextResponse.json(
    { success: false, error: 'Retired. Use coach platform link flow with email verification.' },
    { status: 410 }
  );
}