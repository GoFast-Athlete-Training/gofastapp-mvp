export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { parseCivilDay } from "@/lib/activations/civil-day";
import { uniqueClubActivationSlug } from "@/lib/activations/activation-slug";
import { serializeClubActivation } from "@/lib/activations/serialize";
import { leaderAuthFailureResponse, requireRunClubLeader } from "@/lib/run-club-leader-auth";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireRunClubLeader(request, { slug });
  if ("error" in auth) return leaderAuthFailureResponse(auth);

  const rows = await prisma.club_activations.findMany({
    where: { runClubId: auth.club.id },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({
    success: true,
    activations: rows.map(serializeClubActivation),
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireRunClubLeader(request, { slug });
  if ("error" in auth) return leaderAuthFailureResponse(auth);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  if (!name) return NextResponse.json({ success: false, error: "name is required" }, { status: 400 });
  if (!description) {
    return NextResponse.json({ success: false, error: "description is required" }, { status: 400 });
  }

  const row = await prisma.club_activations.create({
    data: {
      runClubId: auth.club.id,
      athleteId: auth.athlete.id,
      origin: "CREATED",
      slug: await uniqueClubActivationSlug(name, async (s) => {
        const hit = await prisma.club_activations.findUnique({ where: { slug: s }, select: { id: true } });
        return Boolean(hit);
      }),
      name,
      description,
      proposedDay: parseCivilDay(body.proposedDay),
      city: typeof body.city === "string" && body.city.trim() ? body.city.trim() : null,
      state: typeof body.state === "string" && body.state.trim() ? body.state.trim() : null,
    },
  });

  return NextResponse.json({ success: true, activation: serializeClubActivation(row) });
}
