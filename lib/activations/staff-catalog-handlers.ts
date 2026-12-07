import { parseCivilDay, dayFromIsoOrCivil } from "@/lib/activations/civil-day";
import { uniqueActivationSlug } from "@/lib/activations/activation-slug";
import { parseLinkedClubs } from "@/lib/activations/linked-clubs";
import { parseParticipatingBrands, parseParticipatingClubs } from "@/lib/activations/participation";
import { seedCityRunFromOpportunity } from "@/lib/activations/seed-city-run";
import { serializeOpportunity } from "@/lib/activations/serialize";
import { activationSlugTaken } from "@/lib/activations/slug-available";
import type { RunHuddlePhase } from "@prisma/client";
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

  const name = asString(body.name);
  const description = asString(body.description);
  if (!name) {
    return NextResponse.json({ success: false, error: "name is required" }, { status: 400 });
  }
  if (!description) {
    return NextResponse.json({ success: false, error: "description is required" }, { status: 400 });
  }

  const requestedSlug = asString(body.slug);
  const slug = await uniqueActivationSlug(requestedSlug || name, activationSlugTaken);
  const proposedDay = parseCivilDay(body.proposedDay) ?? dayFromIsoOrCivil(body.proposedDate);
  const phaseRaw = asString(body.phase)?.toUpperCase();
  const phase: RunHuddlePhase =
    phaseRaw === "LIVE" || phaseRaw === "CANCELLED" || phaseRaw === "COMPLETED"
      ? phaseRaw
      : "OPPORTUNITY";

  let row = await prisma.activation_opportunities.create({
    data: {
      slug,
      name,
      description,
      proposedDay,
      city: asString(body.city),
      state: asString(body.state),
      regionSlug: asString(body.regionSlug),
      phase,
      status: asString(body.status)?.toUpperCase() ?? "PROPOSED",
      snapRaceName: asString(body.snapRaceName),
      coordinatorName: asString(body.coordinatorName),
      coordinatorRunClubId: asString(body.coordinatorRunClubId),
      estimatedRunMileage: asNumber(body.estimatedRunMileage),
      leadSponsorName: asString(body.leadSponsorName),
      leadSponsorBrandId: asString(body.leadSponsorBrandId),
      raceRegistryId: asString(body.raceRegistryId),
    },
  });

  row = await seedCityRunFromOpportunity(row);
  return NextResponse.json({ success: true, created: true, opportunity: serializeOpportunity(row) });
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
      ...(body.proposedDay !== undefined
        ? { proposedDay: parseCivilDay(body.proposedDay) ?? dayFromIsoOrCivil(body.proposedDay) }
        : {}),
      ...(asString(body.city) !== undefined ? { city: asString(body.city) } : {}),
      ...(asString(body.state) !== undefined ? { state: asString(body.state) } : {}),
      ...(asString(body.regionSlug) !== undefined ? { regionSlug: asString(body.regionSlug) } : {}),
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