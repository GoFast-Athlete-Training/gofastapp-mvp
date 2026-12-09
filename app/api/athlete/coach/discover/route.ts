export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { listPublishedCoachesForDiscovery } from '@/lib/athlete-coach/discover-published-coaches';

/** GET /api/athlete/coach/discover — published coach storefronts with active offerings (public). */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const limitRaw = searchParams.get('limit');
    const limit = limitRaw ? parseInt(limitRaw, 10) : 20;

    const coaches = await listPublishedCoachesForDiscovery(
      Number.isFinite(limit) ? limit : 20
    );

    return NextResponse.json({ success: true, coaches });
  } catch (e) {
    console.error('GET /api/athlete/coach/discover:', e);
    return NextResponse.json({ success: false, error: 'Server error' }, { status: 500 });
  }
}