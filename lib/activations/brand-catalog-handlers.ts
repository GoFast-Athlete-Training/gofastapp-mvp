import { brandParticipates } from "@/lib/activations/participation";
import { serializeOpportunity } from "@/lib/activations/serialize";
import { activationShareUrl } from "@/lib/activations/share-url";
import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

export async function listBrandActivationsForCompany(companyId: string) {
  const rows = await prisma.activation_opportunities.findMany({
    where: { phase: { not: "CANCELLED" } },
    orderBy: { updatedAt: "desc" },
    take: 200,
  });
  const activations = rows
    .filter((row) => brandParticipates(row, companyId))
    .map((row) => {
      const snap = serializeOpportunity(row);
      return {
        id: snap.id,
        companyId,
        brandUserId: "",
        origin: "CLAIMED" as const,
        opportunityId: snap.id,
        slug: snap.slug,
        name: snap.name,
        description: snap.description,
        proposedDay: snap.proposedDay,
        city: snap.city,
        state: snap.state,
        regionSlug: snap.regionSlug,
        linkedClubs: snap.linkedClubs,
        shareUrl: activationShareUrl(snap.slug),
        createdAt: snap.imprintedAt,
        phase: snap.phase,
      };
    });
  return NextResponse.json({
    success: true,
    activations,
  });
}

/** Retired — staff creates shared activations; brands claim with POST .../claim. */
export async function createBrandActivationForCompany(
  _companyId: string,
  _brandUserId: string,
  _request: NextRequest,
  _companyDisplayName?: string | null,
  _companySlug?: string | null,
) {
  return NextResponse.json(
    {
      success: false,
      error:
        "Brand-created fork activations are retired. Claim a Run Huddle on POST /api/brand/activations/opportunities/{slug}/claim.",
    },
    { status: 410 },
  );
}

/** Retired — use claimOpportunityForBrand. */
export async function joinOpportunityForCompany(
  companyId: string,
  brandUserId: string,
  opportunitySlug: string,
  _companySlug?: string | null,
  companyDisplayName?: string | null,
) {
  const { claimOpportunityForBrand } = await import("@/lib/activations/claim-handlers");
  return claimOpportunityForBrand(
    companyId,
    brandUserId,
    opportunitySlug,
    companyDisplayName?.trim() || "Brand",
  );
}