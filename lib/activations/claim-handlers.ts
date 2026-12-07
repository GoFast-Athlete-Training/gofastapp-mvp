import { claimBrandOnActivation, claimClubOnActivation } from "@/lib/activations/participation";
import { serializeOpportunity } from "@/lib/activations/serialize";
import { activationShareUrl } from "@/lib/activations/share-url";
import { prisma } from "@/lib/prisma";
import type { RunHuddlePhase } from "@prisma/client";
import { NextResponse } from "next/server";

const CLAIMABLE_PHASES = new Set<RunHuddlePhase>(["OPPORTUNITY", "LIVE"]);

export async function claimOpportunityForBrand(
  companyId: string,
  brandUserId: string,
  opportunitySlug: string,
  displayName: string,
  role?: "lead" | "supporting" | "store",
) {
  const slug = opportunitySlug.trim();
  if (!slug) {
    return NextResponse.json({ success: false, error: "slug required" }, { status: 400 });
  }

  const row = await prisma.activation_opportunities.findFirst({
    where: { slug, phase: { not: "CANCELLED" } },
  });
  if (!row || !CLAIMABLE_PHASES.has(row.phase)) {
    return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  }

  const participation = claimBrandOnActivation({
    leadSponsorName: row.leadSponsorName,
    leadSponsorBrandId: row.leadSponsorBrandId,
    participatingBrands: row.participatingBrands,
    companyId,
    brandUserId,
    displayName: displayName.trim() || "Brand",
    role,
  });

  const updated = await prisma.activation_opportunities.update({
    where: { id: row.id },
    data: participation,
  });

  return NextResponse.json({
    success: true,
    created: true,
    activation: {
      ...serializeOpportunity(updated),
      shareUrl: activationShareUrl(updated.slug),
      companyId,
    },
  });
}

export async function claimOpportunityForClub(
  runClubId: string,
  clubName: string,
  athleteId: string,
  opportunitySlug: string,
) {
  const slug = opportunitySlug.trim();
  if (!slug) {
    return NextResponse.json({ success: false, error: "opportunitySlug is required" }, { status: 400 });
  }

  const row = await prisma.activation_opportunities.findFirst({
    where: { slug, phase: { not: "CANCELLED" } },
  });
  if (!row || !CLAIMABLE_PHASES.has(row.phase)) {
    return NextResponse.json({ success: false, error: "Opportunity not found" }, { status: 404 });
  }

  const participation = claimClubOnActivation({
    coordinatorName: row.coordinatorName,
    coordinatorRunClubId: row.coordinatorRunClubId,
    participatingClubs: row.participatingClubs,
    runClubId,
    clubName,
    athleteId,
  });

  const updated = await prisma.activation_opportunities.update({
    where: { id: row.id },
    data: participation,
  });

  return NextResponse.json({
    success: true,
    created: true,
    activation: {
      ...serializeOpportunity(updated),
      shareUrl: activationShareUrl(updated.slug),
      runClubId,
    },
  });
}