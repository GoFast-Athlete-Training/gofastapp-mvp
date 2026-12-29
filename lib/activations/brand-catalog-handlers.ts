import { uniqueActivationSlug } from "@/lib/activations/activation-slug";
import { parseActivationCreateBody } from "@/lib/activations/create-payload";
import { brandParticipates, stampBrandAsCreator } from "@/lib/activations/participation";
import { brandCreatedAuthorship } from "@/lib/activations/runhuddle-meta";
import { serializeOpportunity } from "@/lib/activations/serialize";
import { activationSlugTaken } from "@/lib/activations/slug-available";
import { activationShareUrl } from "@/lib/activations/share-url";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

export async function listBrandActivationsForCompany(companyId: string) {
  const rows = await prisma.runhuddle_activations.findMany({
    where: { lifecycle: { not: "cancelled" } },
    orderBy: { updatedAt: "desc" },
    take: 200,
  });
  const auth = brandCreatedAuthorship(companyId);
  const activations = rows
    .filter(
      (row) =>
        brandParticipates(row, companyId) ||
        (row.authorType === "BRAND" && row.authorId === companyId),
    )
    .map((row) => {
      const snap = serializeOpportunity(row);
      const created =
        row.authorType === auth.authorType && row.authorId === auth.authorId;
      return {
        id: snap.id,
        companyId,
        brandUserId: row.createdByBrandUserId ?? "",
        origin: created ? ("CREATED" as const) : ("CLAIMED" as const),
        opportunityId: snap.id,
        slug: snap.slug,
        name: snap.name,
        description: snap.publicDescription ?? snap.description,
        proposedDay: snap.proposedDay,
        localStartTime: snap.localStartTime,
        venueAddress: snap.venueAddress,
        city: snap.city,
        state: snap.state,
        regionSlug: snap.regionSlug,
        posterUrl: snap.posterUrl,
        linkedClubs: snap.linkedClubs,
        shareUrl: activationShareUrl(snap.slug),
        createdAt: snap.imprintedAt,
        lifecycle: snap.lifecycle,
        visibility: snap.visibility,
      };
    });
  return NextResponse.json({
    success: true,
    activations,
  });
}

export async function createBrandActivationForCompany(
  companyId: string,
  brandUserId: string,
  request: NextRequest,
  companyDisplayName?: string | null,
  _companySlug?: string | null,
) {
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

  const displayName = companyDisplayName?.trim() || parsed.data.hostStoreName || "Brand";
  const hostStoreName =
    parsed.data.hostMode === "HOST_AT_STORE"
      ? parsed.data.hostStoreName || displayName
      : parsed.data.hostStoreName;
  const participation = stampBrandAsCreator({
    companyId,
    brandUserId,
    displayName,
    hostMode: parsed.data.hostMode,
  });
  const slug = await uniqueActivationSlug(parsed.data.name, activationSlugTaken);
  const auth = brandCreatedAuthorship(companyId);

  const row = await prisma.runhuddle_activations.create({
    data: {
      slug,
      name: parsed.data.name,
      description: parsed.data.description,
      concept: parsed.data.concept,
      publicDescription: parsed.data.publicDescription,
      posterUrl: parsed.data.posterUrl,
      proposedDay: parsed.data.proposedDay,
      localStartTime: parsed.data.localStartTime,
      venueAddress: parsed.data.venueAddress,
      city: parsed.data.city,
      state: parsed.data.state,
      regionSlug: parsed.data.regionSlug,
      hostMode: parsed.data.hostMode,
      hostStoreName,
      snapRaceName: parsed.data.snapRaceName,
      raceRegistryId: parsed.data.raceRegistryId,
      leadSponsorName: participation.leadSponsorName,
      leadSponsorBrandId: participation.leadSponsorBrandId,
      participatingBrands: participation.participatingBrands,
      participatingClubs: parsed.data.invitedClubs as unknown as Prisma.InputJsonValue,
      authorType: auth.authorType,
      authorId: auth.authorId,
      authorshipBoundary: auth.authorshipBoundary,
      visibility: "draft",
      lifecycle: "draft",
      createdByBrandUserId: brandUserId,
    },
  });

  const snap = serializeOpportunity(row);
  return NextResponse.json({
    success: true,
    created: true,
    activation: {
      ...snap,
      companyId,
      origin: "CREATED" as const,
      shareUrl: activationShareUrl(row.slug),
    },
    opportunity: snap,
  });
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