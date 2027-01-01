export const dynamic = "force-dynamic";

import {
  runhuddleRaceRelationInclude,
  serializePublicOpportunity,
} from "@/lib/activations/serialize";
import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

export async function GET(_request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const trimmed = slug?.trim();
  if (!trimmed) {
    return NextResponse.json({ success: false, error: "slug required" }, { status: 400 });
  }

  const row = await prisma.runhuddle_activations.findFirst({
    where: {
      slug: trimmed,
      visibility: "published",
      lifecycle: { not: "cancelled" },
    },
    include: runhuddleRaceRelationInclude,
  });
  if (row) {
    const activation = serializePublicOpportunity(row);
    return NextResponse.json({
      success: true,
      kind: "activation",
      activation,
      opportunity: activation,
    });
  }

  return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
}