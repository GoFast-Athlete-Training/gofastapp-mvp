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

  const row = await prisma.runhuddle_activations.findFirst({
    where: {
      slug: trimmed,
      authorType: "CLUB",
      visibility: "published",
      lifecycle: { not: "cancelled" },
    },
  });
  if (!row) {
    return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  }

  const club =
    row.authorId != null
      ? await prisma.run_clubs.findUnique({
          where: { id: row.authorId },
          select: { name: true, slug: true },
        })
      : null;

  return NextResponse.json({
    success: true,
    kind: "club_created",
    activation: {
      ...serializePublicOpportunity(row),
      clubName: club?.name ?? row.coordinatorName,
      clubSlug: club?.slug ?? null,
    },
  });
}