export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { fetchPublicOpportunityBySlug } from "@/lib/activations/brand-engage";
import { uniqueClubActivationSlug } from "@/lib/activations/activation-slug";
import { serializeClubActivation } from "@/lib/activations/serialize";
import { leaderAuthFailureResponse, requireRunClubLeader } from "@/lib/run-club-leader-auth";
import { prisma } from "@/lib/prisma";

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

  const opportunitySlug = typeof body.opportunitySlug === "string" ? body.opportunitySlug.trim() : "";
  if (!opportunitySlug) {
    return NextResponse.json({ success: false, error: "opportunitySlug is required" }, { status: 400 });
  }

  const opportunity = await fetchPublicOpportunityBySlug(opportunitySlug);
  if (!opportunity) {
    return NextResponse.json({ success: false, error: "Opportunity not found" }, { status: 404 });
  }

  const existing = await prisma.club_activations.findFirst({
    where: { runClubId: auth.club.id, opportunityId: opportunity.id },
  });
  if (existing) {
    return NextResponse.json({
      success: true,
      created: false,
      activation: serializeClubActivation(existing),
    });
  }

  const row = await prisma.club_activations.create({
    data: {
      runClubId: auth.club.id,
      athleteId: auth.athlete.id,
      origin: "CLAIMED",
      opportunityId: opportunity.id,
      slug: await uniqueClubActivationSlug(`${opportunity.slug}-${auth.club.slug ?? "club"}`, async (s) => {
        const hit = await prisma.club_activations.findUnique({ where: { slug: s }, select: { id: true } });
        return Boolean(hit);
      }),
      name: opportunity.name,
      description: opportunity.description,
      proposedDay: opportunity.proposedDay,
      city: opportunity.city,
      state: opportunity.state,
      regionSlug: opportunity.regionSlug,
    },
  });

  return NextResponse.json({ success: true, created: true, activation: serializeClubActivation(row) });
}
