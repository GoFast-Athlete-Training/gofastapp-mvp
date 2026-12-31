export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { buildStravaAuthUrl, getStravaRedirectUri } from '@/lib/strava-oauth';
import { requireAthleteFromBearer } from '@/lib/training/require-athlete';

/**
 * GET /api/auth/strava/authorize?athleteId=xxx
 *
 * Returns Strava authorization URL for a popup connect flow.
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAthleteFromBearer(request);
    if ('error' in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const url = new URL(request.url);
    const athleteId = url.searchParams.get('athleteId');
    if (!athleteId) {
      return NextResponse.json({ error: 'athleteId is required' }, { status: 400 });
    }
    if (athleteId !== auth.athlete.id) {
      return NextResponse.json({ error: 'athleteId does not match signed-in athlete' }, { status: 403 });
    }

    const redirectUri = getStravaRedirectUri();
    const authUrl = buildStravaAuthUrl(athleteId, redirectUri);

    console.log('✅ Strava OAuth authorization URL generated');
    console.log('🔵 Redirect URI:', redirectUri);

    return NextResponse.json({ success: true, authUrl });
  } catch (error: unknown) {
    console.error('❌ Strava authorize error:', error);
    const msg = error instanceof Error ? error.message : 'Failed to initiate Strava OAuth';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}