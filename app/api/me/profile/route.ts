export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { requireAthleteFromBearer } from '@/lib/training/require-athlete';
import { prisma } from '@/lib/prisma';
import { athletePublicProfileUrl } from '@/lib/athlete-profile/public-slug';
import { buildOwnerProfilePatch } from '@/lib/athlete-profile/owner-patch';
import { groupOwnerProfileSections } from '@/lib/athlete-profile/owner-profile-sections';
import {
  athleteOwnerCommercialSelect,
  athletePublicIdentitySelect,
  athletePublicKitSelect,
  athletePublicSlimSelect,
  athletePublicStatsSelect,
} from '@/lib/athlete-profile/selects';

const ownerSelect = {
  ...athletePublicSlimSelect,
  ...athletePublicIdentitySelect,
  ...athletePublicKitSelect,
  ...athletePublicStatsSelect,
  ...athleteOwnerCommercialSelect,
  myBestRunPhotoURL: true,
} as const;

/** GET /api/me/profile — owner spine + commercial + GWM opt-in */
export async function GET(request: Request) {
  try {
    const auth = await requireAthleteFromBearer(request);
    if ('error' in auth) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }

    const row = await prisma.athlete.findUnique({
      where: { id: auth.athlete.id },
      select: ownerSelect,
    });

    if (!row) {
      return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      profile: row,
      sections: groupOwnerProfileSections(row as Record<string, unknown>),
      publicUrl: athletePublicProfileUrl(row),
    });
  } catch (e) {
    console.error('GET /api/me/profile', e);
    return NextResponse.json({ success: false, error: 'Server error' }, { status: 500 });
  }
}

/** PATCH /api/me/profile — GoFast With Me spine + commercial fields */
export async function PATCH(request: Request) {
  try {
    const auth = await requireAthleteFromBearer(request);
    if ('error' in auth) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }

    const body = (await request.json()) as Record<string, unknown>;
    const data = buildOwnerProfilePatch(body);

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ success: false, error: 'No valid fields' }, { status: 400 });
    }

    const row = await prisma.athlete.update({
      where: { id: auth.athlete.id },
      data: { ...data, updatedAt: new Date() },
      select: ownerSelect,
    });

    return NextResponse.json({
      success: true,
      profile: row,
      publicUrl: athletePublicProfileUrl(row),
    });
  } catch (e) {
    console.error('PATCH /api/me/profile', e);
    return NextResponse.json({ success: false, error: 'Server error' }, { status: 500 });
  }
}