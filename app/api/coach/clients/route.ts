export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireCoachFromBearer } from "@/lib/training/assert-coach-bearer-auth";

/** GET — client athletes for this coach. */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireCoachFromBearer(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const rows = await prisma.coach_client_athletes.findMany({
      where: { coachId: auth.coach.id },
      orderBy: { updatedAt: "desc" },
      include: {
        athlete: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            gofastHandle: true,
            photoURL: true,
          },
        },
      },
    });

    return NextResponse.json({
      clients: rows.map((r) => ({
        id: r.id,
        athleteId: r.athleteId,
        notes: r.notes,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        athlete: r.athlete,
      })),
    });
  } catch (e: unknown) {
    console.error("GET /api/coach/clients", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to load clients" },
      { status: 500 },
    );
  }
}

/** POST — upsert coach_client_athletes for a Prod athlete id. */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireCoachFromBearer(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = (await request.json()) as Record<string, unknown>;
    const athleteId = typeof body.athleteId === "string" ? body.athleteId.trim() : "";
    if (!athleteId) {
      return NextResponse.json({ error: "athleteId is required" }, { status: 400 });
    }

    const athlete = await prisma.athlete.findUnique({
      where: { id: athleteId },
      select: { id: true },
    });
    if (!athlete) {
      return NextResponse.json({ error: "Athlete not found" }, { status: 404 });
    }

    const notes =
      typeof body.notes === "string" ? body.notes.trim() || null : undefined;

    const row = await prisma.coach_client_athletes.upsert({
      where: {
        coachId_athleteId: { coachId: auth.coach.id, athleteId },
      },
      create: {
        coachId: auth.coach.id,
        athleteId,
        notes: notes ?? null,
        updatedAt: new Date(),
      },
      update: {
        ...(notes !== undefined ? { notes } : {}),
        updatedAt: new Date(),
      },
    });

    return NextResponse.json(
      {
        client: {
          id: row.id,
          athleteId: row.athleteId,
          notes: row.notes,
        },
      },
      { status: 201 },
    );
  } catch (e: unknown) {
    console.error("POST /api/coach/clients", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to link client" },
      { status: 500 },
    );
  }
}