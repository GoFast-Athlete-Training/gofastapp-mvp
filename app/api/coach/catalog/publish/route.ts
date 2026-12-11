export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { AthleteCoachProgramType } from '@prisma/client';
import { adminAuth } from '@/lib/firebaseAdmin';
import { prisma } from '@/lib/prisma';
import { GOFAST_COMPANY_ID } from '@/lib/goFastCompanyConfig';
import { createAthlete } from '@/lib/domain-athlete';
import { normalizeGoFastWithMeSlug } from '@/lib/gofast-with-me/gofast-with-me-url-service';
import { athleteHasCoachDesignation } from '@/lib/coach-athlete-designation';
import { ensureAthleteCoachProfile } from '@/lib/athlete-coach/athlete-coach-service';
import { coachPublicLandingUrl } from '@/lib/athlete-coach/coach-public-url';
import { upsertAthleteCompanyForAthlete } from '@/lib/athlete-company/athlete-company-service';

const PROGRAM_TYPES = new Set<string>(Object.values(AthleteCoachProgramType));

type PublishProgram = {
  name: string;
  description?: string | null;
  durationWeeks?: number | null;
  type?: string;
  priceCents?: number | null;
  priceDisplay?: string | null;
};

type PublishBody = {
  profile?: {
    coachExperienceBio?: string | null;
    trainingFocus?: string | null;
    trainingMethod?: string | null;
    companyName?: string | null;
    discoveryCallUrl?: string | null;
    city?: string | null;
    state?: string | null;
  };
  athlete?: {
    firstName?: string | null;
    lastName?: string | null;
    photoURL?: string | null;
    city?: string | null;
    state?: string | null;
    handle?: string | null;
  };
  programs?: PublishProgram[];
  company?: {
    name?: string | null;
    logoUrl?: string | null;
    websiteUrl?: string | null;
  };
  isPublished?: boolean;
};

async function uniqueHandle(preferred: string, athleteId: string): Promise<string> {
  let base = normalizeGoFastWithMeSlug(preferred) || `coach${athleteId.slice(-6)}`;
  if (!base) base = `coach${Date.now().toString(36)}`;
  for (let i = 0; i < 12; i++) {
    const candidate = i === 0 ? base : `${base}${i}`;
    const clash = await prisma.athlete.findFirst({
      where: {
        gofastHandle: { equals: candidate, mode: 'insensitive' },
        NOT: { id: athleteId },
      },
      select: { id: true },
    });
    if (!clash) return candidate;
  }
  return `${base}${Date.now().toString(36)}`.slice(0, 48);
}

/**
 * POST /api/coach/catalog/publish
 * Coach Firebase Bearer → published athlete_coach_* catalog (designation required; no isCoach writes).
 * Does not merge Coach.id with Athlete.id.
 */
export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    let decoded;
    try {
      decoded = await adminAuth.verifyIdToken(authHeader.slice(7));
    } catch {
      return NextResponse.json({ success: false, error: 'Invalid token' }, { status: 401 });
    }

    let body: PublishBody = {};
    try {
      body = (await request.json()) as PublishBody;
    } catch {
      return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 });
    }

    const firebaseId = decoded.uid;
    const email = decoded.email?.trim() || null;
    const tokenName =
      (decoded as { name?: string }).name ||
      (decoded as { displayName?: string }).displayName ||
      '';
    const nameParts = tokenName.trim().split(/\s+/).filter(Boolean);
    const tokenFirst = nameParts[0] || null;
    const tokenLast = nameParts.length > 1 ? nameParts.slice(1).join(' ') : null;

    let company = await prisma.go_fast_companies.findUnique({
      where: { id: GOFAST_COMPANY_ID },
      select: { id: true },
    });
    if (!company) {
      company = await prisma.go_fast_companies.findFirst({
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
    }
    if (!company) {
      return NextResponse.json(
        { success: false, error: 'No GoFast company configured' },
        { status: 500 }
      );
    }

    const existingAthlete = await prisma.athlete.findUnique({
      where: { firebaseId },
      select: {
        id: true,
        gofastHandle: true,
        firstName: true,
        lastName: true,
      },
    });

    const firstName =
      body.athlete?.firstName?.trim() ||
      existingAthlete?.firstName ||
      tokenFirst;
    const lastName =
      body.athlete?.lastName?.trim() ||
      existingAthlete?.lastName ||
      tokenLast;

    let athleteId: string;
    if (existingAthlete) {
      athleteId = existingAthlete.id;
      await prisma.athlete.update({
        where: { id: athleteId },
        data: {
          ...(email ? { email } : {}),
          ...(firstName !== undefined ? { firstName } : {}),
          ...(lastName !== undefined ? { lastName } : {}),
          ...(body.athlete?.photoURL !== undefined
            ? { photoURL: body.athlete.photoURL?.trim() || null }
            : {}),
          ...(body.athlete?.city !== undefined
            ? { city: body.athlete.city?.trim() || null }
            : {}),
          ...(body.athlete?.state !== undefined
            ? { state: body.athlete.state?.trim() || null }
            : {}),
        },
      });
    } else {
      const lookupEmail = email;
      if (lookupEmail) {
        const emailHits = await prisma.athlete.findMany({
          where: { email: { equals: lookupEmail, mode: 'insensitive' } },
          select: { id: true },
          take: 2,
        });
        if (emailHits.length > 0) {
          return NextResponse.json(
            {
              success: false,
              error: 'athlete_exists_for_email',
              athleteId: emailHits[0].id,
            },
            { status: 409 }
          );
        }
      }
      const created = await createAthlete({
        firebaseId,
        email: email ?? undefined,
        firstName: firstName ?? undefined,
        lastName: lastName ?? undefined,
        companyId: company.id,
      });
      athleteId = created.id;
      await prisma.athlete.update({
        where: { id: athleteId },
        data: {
          photoURL: body.athlete?.photoURL?.trim() || null,
          city: body.athlete?.city?.trim() || null,
          state: body.athlete?.state?.trim() || null,
        },
      });
    }

    const designated = await athleteHasCoachDesignation(athleteId);
    if (!designated) {
      return NextResponse.json(
        {
          success: false,
          error: 'Complete coach onboarding on Coach Platform before publishing.',
        },
        { status: 403 }
      );
    }

    const handlePref =
      body.athlete?.handle?.trim() ||
      existingAthlete?.gofastHandle ||
      [firstName, lastName].filter(Boolean).join('') ||
      email?.split('@')[0] ||
      `coach${athleteId.slice(-6)}`;
    const handle = await uniqueHandle(handlePref, athleteId);
    await prisma.athlete.update({
      where: { id: athleteId },
      data: { gofastHandle: handle },
    });

    await ensureAthleteCoachProfile(athleteId);

    const p = body.profile ?? {};
    const isPublished = body.isPublished !== false;
    const companyNameFromProfile = p.companyName?.trim() || null;
    const companyInput = body.company;
    const companyNameToUpsert =
      companyInput?.name?.trim() || companyNameFromProfile || null;

    if (companyNameToUpsert) {
      await upsertAthleteCompanyForAthlete(athleteId, {
        name: companyNameToUpsert,
        logoUrl: companyInput?.logoUrl,
        websiteUrl: companyInput?.websiteUrl,
      });
    }

    await prisma.athlete_coach_profiles.update({
      where: { athleteId },
      data: {
        ...(p.coachExperienceBio !== undefined
          ? { coachExperienceBio: p.coachExperienceBio?.trim() || null }
          : {}),
        ...(p.trainingFocus !== undefined
          ? { trainingFocus: p.trainingFocus?.trim() || null }
          : {}),
        ...(p.trainingMethod !== undefined
          ? { trainingMethod: p.trainingMethod?.trim() || null }
          : {}),
        ...(p.companyName !== undefined
          ? { companyName: p.companyName?.trim() || null }
          : {}),
        ...(p.discoveryCallUrl !== undefined
          ? { discoveryCallUrl: p.discoveryCallUrl?.trim() || null }
          : {}),
        ...(p.city !== undefined ? { city: p.city?.trim() || null } : {}),
        ...(p.state !== undefined ? { state: p.state?.trim() || null } : {}),
        isPublished,
      },
    });

    if (Array.isArray(body.programs)) {
      await prisma.athlete_coach_programs.updateMany({
        where: { athleteId },
        data: { isActive: false },
      });

      let sortOrder = 0;
      for (const prog of body.programs) {
        const name = prog.name?.trim();
        if (!name) continue;
        const typeRaw = (prog.type || 'GENERAL_TRAINING').toUpperCase();
        const type = PROGRAM_TYPES.has(typeRaw)
          ? (typeRaw as AthleteCoachProgramType)
          : AthleteCoachProgramType.GENERAL_TRAINING;

        const created = await prisma.athlete_coach_programs.create({
          data: {
            athleteId,
            name,
            description: prog.description?.trim() || null,
            durationWeeks:
              typeof prog.durationWeeks === 'number' ? prog.durationWeeks : null,
            type,
            isActive: true,
            sortOrder: sortOrder++,
          },
        });

        const offeringName =
          prog.priceDisplay?.trim() ||
          (typeof prog.priceCents === 'number'
            ? `$${(prog.priceCents / 100).toFixed(0)}`
            : null) ||
          'Standard';

        await prisma.athlete_coach_offerings.create({
          data: {
            coachProgramId: created.id,
            name: offeringName,
            priceCents: typeof prog.priceCents === 'number' ? prog.priceCents : null,
            priceDisplay: prog.priceDisplay?.trim() || null,
            isActive: true,
            sortOrder: 0,
          },
        });
      }
    }

    const publicCoachUrl = coachPublicLandingUrl(handle);

    return NextResponse.json({
      success: true,
      athleteId,
      handle,
      publicCoachUrl,
      isPublished,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('COACH CATALOG PUBLISH:', err);
    return NextResponse.json(
      { success: false, error: 'Server error', details: message },
      { status: 500 }
    );
  }
}
