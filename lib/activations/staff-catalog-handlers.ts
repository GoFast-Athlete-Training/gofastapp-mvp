import { parseCivilDay, dayFromIsoOrCivil } from "@/lib/activations/civil-day";
import { uniqueActivationSlug } from "@/lib/activations/activation-slug";
import { parseLinkedClubs } from "@/lib/activations/linked-clubs";
import { seedCityRunFromOpportunity } from "@/lib/activations/seed-city-run";
import {
  serializeBrandActivation,
  serializeClubActivation,
  serializeOpportunity,
} from "@/lib/activations/serialize";
import { activationSlugTaken } from "@/lib/activations/slug-available";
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

export async function listActivationOpportunities() {
  const rows = await prisma.activation_opportunities.findMany({
    orderBy: [{ proposedDay: "asc" }, { name: "asc" }],
    take: 200,
  });
  return NextResponse.json({
    success: true,
    opportunities: rows.map(serializeOpportunity),
  });
}

export async function imprintActivationOpportunity(request: NextRequest) {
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
    return NextResponse.json(
      { success: false, error: "description is required to imprint" },
      { status: 400 },
    );
  }

  const gsmActivationId = asString(body.gsmActivationId);
  const requestedSlug = asString(body.slug);
  const proposedDay = parseCivilDay(body.proposedDay) ?? dayFromIsoOrCivil(body.proposedDate);
  const raceRegistryId = asString(body.raceRegistryId);

  const data = {
    name,
    description,
    proposedDay,
    city: asString(body.city),
    state: asString(body.state),
    regionSlug: asString(body.regionSlug),
    status: asString(body.status)?.toUpperCase() ?? "PROPOSED",
    snapRaceName: asString(body.snapRaceName),
    coordinatorName: asString(body.coordinatorName),
    estimatedRunMileage: asNumber(body.estimatedRunMileage),
    leadSponsorName: asString(body.leadSponsorName),
    raceRegistryId,
    imprintedAt: new Date(),
  };

  let row;
  let created = false;

  if (gsmActivationId) {
    const existing = await prisma.activation_opportunities.findUnique({
      where: { gsmActivationId },
    });
    if (existing) {
      const slug =
        requestedSlug && requestedSlug !== existing.slug && !(await activationSlugTaken(requestedSlug))
          ? requestedSlug
          : existing.slug;
      row = await prisma.activation_opportunities.update({
        where: { id: existing.id },
        data: { ...data, slug },
      });
    }
  }

  if (!row) {
    const slug = await uniqueActivationSlug(requestedSlug || name, activationSlugTaken);
    row = await prisma.activation_opportunities.create({
      data: {
        ...data,
        slug,
        gsmActivationId,
      },
    });
    created = true;
  }

  row = await seedCityRunFromOpportunity(row);

  return NextResponse.json({
    success: true,
    created,
    opportunity: serializeOpportunity(row),
  });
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
  const raceRegistryId =
    body.raceRegistryId === null ? null : asString(body.raceRegistryId) ?? undefined;

  let row = await prisma.activation_opportunities.update({
    where: { id },
    data: {
      ...(status ? { status: status.toUpperCase() } : {}),
      ...(raceRegistryId !== undefined ? { raceRegistryId } : {}),
    },
  });

  row = await seedCityRunFromOpportunity(row);
  return NextResponse.json({ success: true, opportunity: serializeOpportunity(row) });
}

export async function listBrandActivationsForStaff(request: NextRequest) {
  const origin = request.nextUrl.searchParams.get("origin")?.trim().toUpperCase();
  const rows = await prisma.brand_activations.findMany({
    where: origin === "CLAIMED" || origin === "CREATED" ? { origin } : undefined,
    orderBy: { createdAt: "desc" },
    take: 300,
  });

  return NextResponse.json({
    success: true,
    activations: rows.map((row) => ({
      ...serializeBrandActivation(row),
      companyName: row.companyDisplayName,
      companySlug: row.companySlug,
    })),
  });
}

export async function getBrandActivationForStaff(id: string) {
  const row = await prisma.brand_activations.findUnique({ where: { id } });
  if (!row) {
    return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({
    success: true,
    activation: {
      ...serializeBrandActivation(row),
      companyName: row.companyDisplayName,
      companySlug: row.companySlug,
    },
  });
}

export async function patchBrandActivationClubsForStaff(id: string, request: NextRequest) {
  const existing = await prisma.brand_activations.findUnique({ where: { id } });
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

  const row = await prisma.brand_activations.update({
    where: { id },
    data: { linkedClubs: clubs },
  });

  return NextResponse.json({ success: true, activation: serializeBrandActivation(row) });
}

export async function listClubActivationsForStaff(request: NextRequest) {
  const origin = request.nextUrl.searchParams.get("origin")?.trim().toUpperCase();
  const rows = await prisma.club_activations.findMany({
    where: origin === "CLAIMED" || origin === "CREATED" ? { origin } : undefined,
    include: { run_clubs: { select: { id: true, name: true, slug: true } } },
    orderBy: { createdAt: "desc" },
    take: 300,
  });

  return NextResponse.json({
    success: true,
    activations: rows.map((row) => ({
      ...serializeClubActivation(row),
      clubName: row.run_clubs.name,
      clubSlug: row.run_clubs.slug,
    })),
  });
}

export async function getClubActivationForStaff(id: string) {
  const row = await prisma.club_activations.findUnique({
    where: { id },
    include: { run_clubs: { select: { id: true, name: true, slug: true } } },
  });
  if (!row) {
    return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({
    success: true,
    activation: {
      ...serializeClubActivation(row),
      clubName: row.run_clubs.name,
      clubSlug: row.run_clubs.slug,
    },
  });
}

export async function patchClubActivationClubsForStaff(id: string, request: NextRequest) {
  const existing = await prisma.club_activations.findUnique({ where: { id } });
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

  const row = await prisma.club_activations.update({
    where: { id },
    data: { linkedClubs: clubs },
  });
  return NextResponse.json({ success: true, activation: serializeClubActivation(row) });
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