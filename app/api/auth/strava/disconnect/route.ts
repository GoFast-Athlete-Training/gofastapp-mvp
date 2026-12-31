export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { requireAthleteFromBearer } from '@/lib/training/require-athlete';
import { disconnectStrava } from '@/lib/domain-strava';

/**
 * POST /api/auth/strava/disconnect
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireAthleteFromBearer(request);
    if ('error' in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    await disconnectStrava(auth.athlete.id);
    return NextResponse.json({ success: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Disconnect failed';
    console.error('POST /api/auth/strava/disconnect', e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}