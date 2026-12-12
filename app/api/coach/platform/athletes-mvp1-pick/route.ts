export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { athleteDisplayName } from '@/lib/coach/athlete-link-display';
import { verifyPlatformBearer } from '@/lib/coach/platform-coach-lanes';

/**
 * GET /api/coach/platform/athletes-mvp1-pick
 * Temporary MVP1 debug — list recent athletes for coach pick test. Delete after env/lookup diagnosis.
 */
export async function GET(request: Request) {
  const auth = await verifyPlatformBearer(request);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  const rows = await prisma.athlete.findMany({
    take: 100,
    orderBy: { updatedAt: 'desc' },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      gofastHandle: true,
      firebaseId: true,
    },
  });

  return NextResponse.json({
    success: true,
    athletes: rows.map((row) => ({
      id: row.id,
      email: row.email,
      gofastHandle: row.gofastHandle,
      firebaseId: row.firebaseId,
      displayName: athleteDisplayName(row),
    })),
  });
}