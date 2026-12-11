export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  AthleteCoachRegistrationFork,
  AthleteCoachRegistrationStatus,
} from '@prisma/client';
import { requireCoachAthleteFromBearer } from '@/lib/athlete-coach/require-coach-athlete';

function parseFork(raw: unknown): AthleteCoachRegistrationFork {
  const v = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (v === 'RACE_SPECIFIC') return AthleteCoachRegistrationFork.RACE_SPECIFIC;
  return AthleteCoachRegistrationFork.ENDURING;
}

function parseStatus(raw: unknown): AthleteCoachRegistrationStatus {
  const v = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (v === 'OPEN') return AthleteCoachRegistrationStatus.OPEN;
  if (v === 'CLOSED') return AthleteCoachRegistrationStatus.CLOSED;
  return AthleteCoachRegistrationStatus.DRAFT;
}

export async function GET(request: Request) {
  const auth = await requireCoachAthleteFromBearer(request);
  if ('error' in auth) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  const registrations = await prisma.athlete_coach_registrations.findMany({
    where: { coachAthleteId: auth.athlete.id },
    orderBy: { updatedAt: 'desc' },
    select: {
      id: true,
      forkKind: true,
      name: true,
      status: true,
      priceCents: true,
      priceDisplay: true,
      slug: true,
      publishedAt: true,
      raceRegistryId: true,
      sourceOfferingId: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return NextResponse.json({ success: true, registrations });
}

export async function POST(request: Request) {
  const auth = await requireCoachAthleteFromBearer(request);
  if ('error' in auth) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  let body: {
    forkKind?: string;
    name?: string;
    whatYouGet?: string | null;
    priceCents?: number | null;
    priceDisplay?: string | null;
    durationWeeks?: number | null;
    suggestedPlanStartDay?: string | null;
    confirmedPlanStartDay?: string | null;
    slug?: string | null;
    status?: string;
    registrationOpensDay?: string | null;
    registrationClosesDay?: string | null;
    sourceOfferingId?: string | null;
    sourceProgramId?: string | null;
    raceRegistryId?: string | null;
  } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 });
  }

  const name = body.name?.trim();
  if (!name) {
    return NextResponse.json({ success: false, error: 'name is required' }, { status: 400 });
  }

  const forkKind = parseFork(body.forkKind);
  const raceRegistryId = body.raceRegistryId?.trim() || null;
  if (forkKind === AthleteCoachRegistrationFork.RACE_SPECIFIC && !raceRegistryId) {
    return NextResponse.json(
      { success: false, error: 'raceRegistryId is required for race_specific registrations' },
      { status: 400 }
    );
  }

  if (raceRegistryId) {
    const race = await prisma.race_registry.findUnique({
      where: { id: raceRegistryId },
      select: { id: true },
    });
    if (!race) {
      return NextResponse.json({ success: false, error: 'race not found' }, { status: 404 });
    }
  }

  const status = parseStatus(body.status);
  const slugRaw = body.slug?.trim();
  const slug = slugRaw ? slugRaw.toLowerCase() : null;

  const registration = await prisma.athlete_coach_registrations.create({
    data: {
      coachAthleteId: auth.athlete.id,
      forkKind,
      name,
      whatYouGet: body.whatYouGet?.trim() || null,
      priceCents:
        typeof body.priceCents === 'number' && body.priceCents >= 0
          ? Math.round(body.priceCents)
          : null,
      priceDisplay: body.priceDisplay?.trim() || null,
      durationWeeks:
        typeof body.durationWeeks === 'number' && body.durationWeeks > 0
          ? Math.round(body.durationWeeks)
          : null,
      suggestedPlanStartDay: body.suggestedPlanStartDay?.trim() || null,
      confirmedPlanStartDay: body.confirmedPlanStartDay?.trim() || null,
      slug,
      status,
      registrationOpensDay: body.registrationOpensDay?.trim() || null,
      registrationClosesDay: body.registrationClosesDay?.trim() || null,
      sourceOfferingId: body.sourceOfferingId?.trim() || null,
      sourceProgramId: body.sourceProgramId?.trim() || null,
      raceRegistryId,
      publishedAt: status === AthleteCoachRegistrationStatus.OPEN ? new Date() : null,
    },
  });

  return NextResponse.json({ success: true, registration });
}