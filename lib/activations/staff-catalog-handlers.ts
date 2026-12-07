import { parseLinkedClubs } from "@/lib/activations/linked-clubs";
import { serializeClubActivation } from "@/lib/activations/serialize";
import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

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