export const dynamic = 'force-dynamic';

import { verifyInternalApiKey } from '@/lib/internal-api-auth';
import { prisma } from '@/lib/prisma';
import { NextRequest, NextResponse } from 'next/server';

const imprintSelect = {
  id: true,
  name: true,
  raceDate: true,
  raceDay: true,
  city: true,
  state: true,
  slug: true,
  logoUrl: true,
  distanceMeters: true,
  distanceLabel: true,
} as const;

/** Machine lane: race_registry snapshot for staff recruitment race imprint. */
export async function GET(request: NextRequest) {
  const authError = verifyInternalApiKey(request);
  if (authError) return authError;

  const id = request.nextUrl.searchParams.get('id')?.trim();
  const slug = request.nextUrl.searchParams.get('slug')?.trim();

  if (!id && !slug) {
    return NextResponse.json(
      { success: false, error: 'id or slug query param required' },
      { status: 400 },
    );
  }

  const race = id
    ? await prisma.race_registry.findUnique({ where: { id }, select: imprintSelect })
    : await prisma.race_registry.findFirst({
        where: { slug: { equals: slug!, mode: 'insensitive' } },
        select: imprintSelect,
      });

  if (!race) {
    return NextResponse.json({ success: false, error: 'Race not found' }, { status: 404 });
  }

  return NextResponse.json({
    success: true,
    snapshot: {
      ...race,
      raceDate: race.raceDate.toISOString(),
    },
  });
}