import { briefFieldsToPrismaData } from "@/lib/activations/activation-brief";
import { parseCivilDay, dayFromIsoOrCivil } from "@/lib/activations/civil-day";
import { uniqueActivationSlug } from "@/lib/activations/activation-slug";
import {
  parseActivationCreateBody,
  parseHostMode,
  parseInvitedClubs,
  parseLocalStartTime,
  type ParsedActivationCreate,
} from "@/lib/activations/create-payload";
import { parseLinkedClubs } from "@/lib/activations/linked-clubs";
import { parseParticipatingBrands, parseParticipatingClubs } from "@/lib/activations/participation";
import { seedCityRunFromOpportunity } from "@/lib/activations/seed-city-run";
import { serializeOpportunity } from "@/lib/activations/serialize";
import { activationSlugTaken } from "@/lib/activations/slug-available";
import type { Prisma, RunHuddlePhase } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

function asString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return v ? v : null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

type StaffCatalogScalars = Omit<
  Prisma.activation_opportunitiesUncheckedCreateInput,
  "id" | "slug" | "createdByKind" | "imprintedAt" | "createdAt" | "updatedAt" | "seededCityRunId" | "seededAt"
>;

function staffCatalogScalars(
  parsed: ParsedActivationCreate,
  body: Record<string, unknown>,
  phase: RunHuddlePhase,
): StaffCatalogScalars {
  return {
    name: parsed.name,
    description: parsed.description,
    concept: parsed.concept,
    publicDescription: parsed.publicDescription,
    posterUrl: parsed.posterUrl,
    proposedDay: parsed.proposedDay,
    localStartTime: parsed.localStartTime,
    venueAddress: parsed.venueAddress,
    city: parsed.city,
    state: parsed.state,
    regionSlug: parsed.regionSlug,
    hostMode: parsed.hostMode,
    hostStoreName: parsed.hostStoreName,
    phase,
    status: asString(body.status)?.toUpperCase() ?? "PROPOSED",
    snapRaceName: parsed.snapRaceName,
    coordinatorName: asString(body.coordinatorName),
    coordinatorRunClubId: asString(body.coordinatorRunClubId),
    estimatedRunMileage: asNumber(body.estimatedRunMileage),
    leadSponsorName: parsed.leadSponsorName,
    leadSponsorBrandId: parsed.leadSponsorBrandId,
    participatingClubs: parsed.invitedClubs as unknown as Prisma.InputJsonValue,
    raceRegistryId: parsed.raceRegistryId,
    ...briefFieldsToPrismaData(parsed.brief),
  };
}

export async function listActivationOpportunities(request?: NextRequest) {
  const phase = request?.nextUrl.searchParams.get("phase")?.trim().toUpperCase();
  const rows = await prisma.activation_opportunities.findMany({
    where:
      phase === "OPPORTUNITY" || phase === "LIVE" || phase === "CANCELLED" || phase === "COMPLETED"
        ? { phase: phase as RunHuddlePhase }
        : undefined,
    orderBy: [{ proposedDay: "asc" }, { name: "asc" }],
    take: 200,
  });
  return NextResponse.json({
    success: true,
    opportunities: rows.map(serializeOpportunity),
  });
}

/** Retired — Run Huddle activations are created on Prod staff API only. */
export async function imprintActivationOpportunity(_request: NextRequest) {
  return NextResponse.json(
    {
      success: false,
      error:
        "Imprint is retired. Create Run Huddle activations with POST /api/staff/activation-opportunities. See docs/RUN_HUDDLE_ACTIVATIONS.md.",
    },
    { status: 410 },
  );
}

export async function createActivationForStaff(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = parseActivationCreateBody(body);
  if (!parsed.ok) {
    return NextResponse.json({ success: false, error: parsed.error }, { status: 400 });
  }

  const gsmActivationId = asString(body.gsmActivationId);
  const phaseRaw = asString(body.phase)?.toUpperCase();
  const phase: RunHuddlePhase =
    phaseRaw === "LIVE" || phaseRaw === "CANCELLED" || phaseRaw === "COMPLETED"
      ? phaseRaw
      : "OPPORTUNITY";
  const scalars = staffCatalogScalars(parsed.data, body, phase);

  if (gsmActivationId) {
    const byGsm = await prisma.activation_opportunities.findUnique({
      where: { gsmActivationId },
    });
    if (byGsm) {
      let row = await prisma.activation_opportunities.update({
        where: { id: byGsm.id },
        data: scalars,
      });
      row = await seedCityRunFromOpportunity(row);
      return NextResponse.json({
        success: true,
        created: false,
        opportunity: serializeOpportunity(row),
      });
    }
  }

  const requestedSlug = asString(body.slug);
  if (requestedSlug) {
    const bySlug = await prisma.activation_opportunities.findFirst({
      where: { slug: requestedSlug },
    });
    if (bySlug) {
      if (gsmActivationId && !bySlug.gsmActivationId) {
        let row = await prisma.activation_opportunities.update({
          where: { id: bySlug.id },
          data: { ...scalars, gsmActivationId },
        });
        row = await seedCityRunFromOpportunity(row);
        return NextResponse.json({
          success: true,
          created: false,
          opportunity: serializeOpportunity(row),
        });
      }
      return NextResponse.json({
        success: true,
        created: false,
        opportunity: serializeOpportunity(bySlug),
      });
    }
  }

  const slug = await uniqueActivationSlug(requestedSlug || parsed.data.name, activationSlugTaken);

  let row = await prisma.activation_opportunities.create({
    data: {
      slug,
      ...scalars,
      createdByKind: "STAFF",
      ...(gsmActivationId ? { gsmActivationId } : {}),
    },
  });

  row = await seedCityRunFromOpportunity(row);
  return NextResponse.json({ success: true, created: true, opportunity: serializeOpportunity(row) });
}

export async function getActivationOpportunityForStaff(id: string) {
  const row = await prisma.activation_opportunities.findUnique({ where: { id } });
  if (!row) {
    return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ success: true, opportunity: serializeOpportunity(row) });
}

export async function patchActivationOpportunityForStaff(id: string, request: NextRequest) {
  const existing = await prisma.activation_opportunities.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
  }

  const status = asString(body.status);
  const phaseRaw = asString(body.phase)?.toUpperCase();
  const raceRegistryId =
    body.raceRegistryId === null ? null : asString(body.raceRegistryId) ?? undefined;

  const publicDescription = asString(body.publicDescription);
  const concept = asString(body.concept);
  const invitedClubs =
    body.invitedClubs !== undefined ? parseInvitedClubs(body.invitedClubs) : undefined;

  let row = await prisma.activation_opportunities.update({
    where: { id },
    data: {
      ...(status ? { status: status.toUpperCase() } : {}),
      ...(phaseRaw === "OPPORTUNITY" ||
      phaseRaw === "LIVE" ||
      phaseRaw === "CANCELLED" ||
      phaseRaw === "COMPLETED"
        ? { phase: phaseRaw as RunHuddlePhase }
        : {}),
      ...(asString(body.name) ? { name: asString(body.name)! } : {}),
      ...(asString(body.description) ? { description: asString(body.description)! } : {}),
      ...(concept !== undefined && body.concept !== undefined ? { concept } : {}),
      ...(publicDescription !== undefined && body.publicDescription !== undefined
        ? {
            publicDescription,
            ...(asString(body.description) ? {} : publicDescription ? { description: publicDescription } : {}),
          }
        : {}),
      ...(body.posterUrl !== undefined ? { posterUrl: asString(body.posterUrl) } : {}),
      ...(body.tagline !== undefined ? { tagline: asString(body.tagline) } : {}),
      ...(body.positioning !== undefined ? { positioning: asString(body.positioning) } : {}),
      ...(body.participantExperience !== undefined
        ? { participantExperience: asString(body.participantExperience) }
        : {}),
      ...(body.targetAudience !== undefined ? { targetAudience: asString(body.targetAudience) } : {}),
      ...(body.estimatedParticipants !== undefined
        ? {
            estimatedParticipants:
              body.estimatedParticipants === null ? null : asNumber(body.estimatedParticipants),
          }
        : {}),
      ...(body.brandOpportunity !== undefined
        ? { brandOpportunity: asString(body.brandOpportunity) }
        : {}),
      ...(body.participationAsk !== undefined
        ? { participationAsk: asString(body.participationAsk) }
        : {}),
      ...(body.proposedDay !== undefined
        ? { proposedDay: parseCivilDay(body.proposedDay) ?? dayFromIsoOrCivil(body.proposedDay) }
        : {}),
      ...(body.localStartTime !== undefined
        ? { localStartTime: parseLocalStartTime(body.localStartTime) }
        : {}),
      ...(body.venueAddress !== undefined ? { venueAddress: asString(body.venueAddress) } : {}),
      ...(asString(body.city) !== undefined ? { city: asString(body.city) } : {}),
      ...(asString(body.state) !== undefined ? { state: asString(body.state) } : {}),
      ...(asString(body.regionSlug) !== undefined ? { regionSlug: asString(body.regionSlug) } : {}),
      ...(body.hostMode !== undefined ? { hostMode: parseHostMode(body.hostMode) } : {}),
      ...(body.hostStoreName !== undefined ? { hostStoreName: asString(body.hostStoreName) } : {}),
      ...(asString(body.leadSponsorName) !== undefined
        ? { leadSponsorName: asString(body.leadSponsorName) }
        : {}),
      ...(asString(body.leadSponsorBrandId) !== undefined
        ? { leadSponsorBrandId: asString(body.leadSponsorBrandId) }
        : {}),
      ...(asString(body.coordinatorName) !== undefined
        ? { coordinatorName: asString(body.coordinatorName) }
        : {}),
      ...(asString(body.coordinatorRunClubId) !== undefined
        ? { coordinatorRunClubId: asString(body.coordinatorRunClubId) }
        : {}),
      ...(invitedClubs
        ? { participatingClubs: invitedClubs as unknown as Prisma.InputJsonValue }
        : {}),
      ...(body.participatingBrands !== undefined
        ? {
            participatingBrands: parseParticipatingBrands(body.participatingBrands) as unknown as Prisma.InputJsonValue,
          }
        : {}),
      ...(body.linkedClubs !== undefined
        ? { linkedClubs: parseLinkedClubs(body.linkedClubs) as unknown as Prisma.InputJsonValue }
        : {}),
      ...(raceRegistryId !== undefined ? { raceRegistryId } : {}),
    },
  });

  row = await seedCityRunFromOpportunity(row);
  return NextResponse.json({ success: true, opportunity: serializeOpportunity(row) });
}

function activationHasBrandParticipation(row: {
  leadSponsorBrandId: string | null;
  leadSponsorName: string | null;
  participatingBrands: unknown;
}): boolean {
  return Boolean(row.leadSponsorBrandId?.trim() || row.leadSponsorName?.trim()) ||
    parseParticipatingBrands(row.participatingBrands).length > 0;
}

function activationHasClubParticipation(row: {
  coordinatorRunClubId: string | null;
  coordinatorName: string | null;
  participatingClubs: unknown;
}): boolean {
  return Boolean(row.coordinatorRunClubId?.trim() || row.coordinatorName?.trim()) ||
    parseParticipatingClubs(row.participatingClubs).length > 0;
}

function staffBrandActivationView(row: Awaited<ReturnType<typeof prisma.activation_opportunities.findFirst>>) {
  if (!row) return null;
  const snap = serializeOpportunity(row);
  const leadBrand = parseParticipatingBrands(row.participatingBrands).find((p) => p.role === "lead");
  return {
    id: snap.id,
    name: snap.name,
    origin: "CLAIMED",
    description: snap.description,
    proposedDay: snap.proposedDay,
    city: snap.city,
    state: snap.state,
    shareUrl: snap.shareUrl,
    companyName: snap.leadSponsorName ?? leadBrand?.name ?? null,
    linkedClubs: snap.linkedClubs,
    participatingBrands: snap.participatingBrands,
    participatingClubs: snap.participatingClubs,
    leadSponsorName: snap.leadSponsorName,
    coordinatorName: snap.coordinatorName,
    slug: snap.slug,
    phase: snap.phase,
  };
}

export async function listBrandActivationsForStaff(_request: NextRequest) {
  const rows = await prisma.activation_opportunities.findMany({
    orderBy: { updatedAt: "desc" },
    take: 400,
  });
  const activations = rows
    .filter(activationHasBrandParticipation)
    .map((row) => staffBrandActivationView(row))
    .filter(Boolean);

  return NextResponse.json({ success: true, activations });
}

export async function getBrandActivationForStaff(id: string) {
  const row = await prisma.activation_opportunities.findUnique({ where: { id } });
  if (!row || !activationHasBrandParticipation(row)) {
    return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ success: true, activation: staffBrandActivationView(row) });
}

export async function patchBrandActivationClubsForStaff(id: string, request: NextRequest) {
  const existing = await prisma.activation_opportunities.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
  }

  const clubs = parseLinkedClubs(
    body && typeof body === "object" && "clubs" in body
      ? (body as { clubs?: unknown }).clubs
      : body,
  );

  const row = await prisma.activation_opportunities.update({
    where: { id },
    data: { linkedClubs: clubs },
  });

  return NextResponse.json({ success: true, activation: staffBrandActivationView(row) });
}

export async function listClubActivationsForStaff(_request: NextRequest) {
  const rows = await prisma.activation_opportunities.findMany({
    orderBy: { updatedAt: "desc" },
    take: 400,
  });

  const activations = rows
    .filter(activationHasClubParticipation)
    .map((row) => {
      const snap = serializeOpportunity(row);
      const clubSnap = parseParticipatingClubs(row.participatingClubs)[0];
      return {
        id: snap.id,
        name: snap.name,
        origin: "CLAIMED",
        description: snap.description,
        proposedDay: snap.proposedDay,
        city: snap.city,
        state: snap.state,
        shareUrl: snap.shareUrl,
        clubName: snap.coordinatorName ?? clubSnap?.name ?? null,
        linkedClubs: snap.linkedClubs,
        slug: snap.slug,
        phase: snap.phase,
      };
    });

  return NextResponse.json({ success: true, activations });
}

export async function getClubActivationForStaff(id: string) {
  const row = await prisma.activation_opportunities.findUnique({ where: { id } });
  if (!row || !activationHasClubParticipation(row)) {
    return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  }
  const snap = serializeOpportunity(row);
  const clubSnap = parseParticipatingClubs(row.participatingClubs)[0];
  return NextResponse.json({
    success: true,
    activation: {
      id: snap.id,
      name: snap.name,
      origin: "CLAIMED",
      description: snap.description,
      proposedDay: snap.proposedDay,
      city: snap.city,
      state: snap.state,
      shareUrl: snap.shareUrl,
      clubName: snap.coordinatorName ?? clubSnap?.name ?? null,
      linkedClubs: snap.linkedClubs,
      slug: snap.slug,
      phase: snap.phase,
    },
  });
}

export async function patchClubActivationClubsForStaff(id: string, request: NextRequest) {
  const existing = await prisma.activation_opportunities.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
  }

  const clubs = parseLinkedClubs(
    body && typeof body === "object" && "clubs" in body
      ? (body as { clubs?: unknown }).clubs
      : body,
  );

  const row = await prisma.activation_opportunities.update({
    where: { id },
    data: { linkedClubs: clubs },
  });
  const snap = serializeOpportunity(row);
  return NextResponse.json({
    success: true,
    activation: {
      id: snap.id,
      name: snap.name,
      linkedClubs: snap.linkedClubs,
      shareUrl: snap.shareUrl,
    },
  });
}

export async function listRunClubsForStaff() {
  const clubs = await prisma.run_clubs.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      slug: true,
      name: true,
      city: true,
      state: true,
      _count: { select: { runSeries: true } },
    },
  });

  return NextResponse.json({
    success: true,
    runClubs: clubs.map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      city: c.city,
      state: c.state,
      seriesCount: c._count.runSeries,
    })),
  });
}