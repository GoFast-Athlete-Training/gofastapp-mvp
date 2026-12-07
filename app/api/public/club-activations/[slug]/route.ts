export const dynamic = "force-dynamic";

import { serializeClubActivation } from "@/lib/activations/serialize";
import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

export async function GET(_request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const trimmed = slug?.trim();
  if (!trimmed) {
    return NextResponse.json({ success: false, error: "slug required" }, { status: 400 });
  }

  const row = await prisma.club_activations.findFirst({
    where: { slug: trimmed, origin: "CREATED" },
    include: { run_clubs: { select: { name: true, slug: true } } },
  });
  if (!row) {
    return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({
    success: true,
    kind: "club_created",
    activation: {
      ...serializeClubActivation(row),
      clubName: row.run_clubs.name,
      clubSlug: row.run_clubs.slug,
    },
  });
}
