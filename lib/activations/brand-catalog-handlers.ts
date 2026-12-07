import { uniqueActivationSlug } from "@/lib/activations/activation-slug";
import { parseCivilDay } from "@/lib/activations/civil-day";
import { serializeBrandActivation } from "@/lib/activations/serialize";
import { activationSlugTaken } from "@/lib/activations/slug-available";
import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

export async function listBrandActivationsForCompany(companyId: string) {
  const rows = await prisma.brand_activations.findMany({
    where: { companyId },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({
    success: true,
    activations: rows.map(serializeBrandActivation),
  });
}

export async function createBrandActivationForCompany(
  companyId: string,
  brandUserId: string,
  request: NextRequest,
  companyDisplayName?: string | null,
  companySlug?: string | null,
) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  if (!name) {
    return NextResponse.json({ success: false, error: "name is required" }, { status: 400 });
  }
  if (!description) {
    return NextResponse.json({ success: false, error: "description is required" }, { status: 400 });
  }

  const slug = await uniqueActivationSlug(name, activationSlugTaken);
  const row = await prisma.brand_activations.create({
    data: {
      companyId,
      brandUserId,
      origin: "CREATED",
      slug,
      name,
      description,
      proposedDay: parseCivilDay(body.proposedDay),
      city: typeof body.city === "string" && body.city.trim() ? body.city.trim() : null,
      state: typeof body.state === "string" && body.state.trim() ? body.state.trim() : null,
      regionSlug:
        typeof body.regionSlug === "string" && body.regionSlug.trim() ? body.regionSlug.trim() : null,
      companyDisplayName: companyDisplayName?.trim() || null,
      companySlug: companySlug?.trim() || null,
    },
  });

  return NextResponse.json({
    success: true,
    activation: serializeBrandActivation(row),
  });
}

export async function joinOpportunityForCompany(
  companyId: string,
  brandUserId: string,
  opportunitySlug: string,
  companySlug?: string | null,
  companyDisplayName?: string | null,
) {
  const opportunity = await prisma.activation_opportunities.findFirst({
    where: { slug: opportunitySlug.trim(), status: { not: "CANCELLED" } },
  });
  if (!opportunity) {
    return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  }

  const existing = await prisma.brand_activations.findFirst({
    where: { companyId, opportunityId: opportunity.id },
  });
  if (existing) {
    return NextResponse.json({
      success: true,
      created: false,
      activation: serializeBrandActivation(existing),
    });
  }

  const claimSlug = await uniqueActivationSlug(
    `${opportunity.slug}-${companySlug || "brand"}`,
    activationSlugTaken,
  );

  const row = await prisma.brand_activations.create({
    data: {
      companyId,
      brandUserId,
      origin: "CLAIMED",
      opportunityId: opportunity.id,
      slug: claimSlug,
      name: opportunity.name,
      description: opportunity.description,
      proposedDay: opportunity.proposedDay,
      city: opportunity.city,
      state: opportunity.state,
      regionSlug: opportunity.regionSlug,
      companyDisplayName: companyDisplayName?.trim() || null,
      companySlug: companySlug?.trim() || null,
    },
  });

  return NextResponse.json({
    success: true,
    created: true,
    activation: serializeBrandActivation(row),
  });
}