export const dynamic = "force-dynamic";

import { serializeBrandActivation, serializeOpportunity } from "@/lib/activations/serialize";
import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

export async function GET(_request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const trimmed = slug?.trim();
  if (!trimmed) {
    return NextResponse.json({ success: false, error: "slug required" }, { status: 400 });
  }

  const opportunity = await prisma.activation_opportunities.findFirst({
    where: { slug: trimmed, status: { not: "CANCELLED" } },
  });
  if (opportunity) {
    return NextResponse.json({
      success: true,
      kind: "opportunity",
      opportunity: serializeOpportunity(opportunity),
    });
  }

  const created = await prisma.brand_activations.findFirst({
    where: { slug: trimmed, origin: "CREATED" },
  });
  if (created) {
    return NextResponse.json({
      success: true,
      kind: "created",
      activation: {
        ...serializeBrandActivation(created),
        companyName: created.companyDisplayName,
      },
    });
  }

  return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
}