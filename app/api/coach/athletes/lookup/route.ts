export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { adminAuth } from '@/lib/firebaseAdmin';
import { prisma } from '@/lib/prisma';

/**
 * GET /api/coach/athletes/lookup?email=|&handle=
 * Coach Firebase Bearer — find Prod athlete by email or gofastHandle for roster convert.
 */
export async function GET(request: NextRequest) {
  const authHeader = request.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  let uid: string;
  try {
    uid = (await adminAuth.verifyIdToken(authHeader.slice(7))).uid;
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid token' }, { status: 401 });
  }

  const coachRow = await prisma.coach.findUnique({
    where: { firebaseId: uid },
    select: { id: true },
  });
  if (!coachRow) {
    return NextResponse.json(
      { success: false, error: 'Coach seat required — call POST /api/coach first' },
      { status: 403 }
    );
  }

  const email = request.nextUrl.searchParams.get('email')?.trim().toLowerCase();
  const handle = request.nextUrl.searchParams.get('handle')?.trim();

  if (!email && !handle) {
    return NextResponse.json(
      { success: false, error: 'email or handle query required' },
      { status: 400 }
    );
  }

  const athlete = await prisma.athlete.findFirst({
    where: email
      ? { email: { equals: email, mode: 'insensitive' } }
      : { gofastHandle: { equals: handle!, mode: 'insensitive' } },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      gofastHandle: true,
      photoURL: true,
    },
  });

  if (!athlete) {
    return NextResponse.json({ success: false, error: 'Athlete not found' }, { status: 404 });
  }

  return NextResponse.json({ success: true, athlete });
}
