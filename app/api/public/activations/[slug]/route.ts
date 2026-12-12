export const dynamic = "force-dynamic";

import { serializePublicOpportunity } from "@/lib/activations/serialize";
import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

export async function GET(_request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const trimmed = slug?.trim();
  if (!trimmed) {
    return NextResponse.json({ success: false, error: "slug required" }, { status: 400 });
  }

  const opportunity = await prisma.activation_opportunities.findFirst({
    where: { slug: trimmed, phase: { not: "CANCELLED" } },
  });
  if (opportunity) {
    return NextResponse.json({
      success: true,
      kind: "activation",
      activation: serializePublicOpportunity(opportunity),
      opportunity: serializePublicOpportunity(opportunity),
    });
  }

  return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
}