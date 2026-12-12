export const dynamic = "force-dynamic";

import { serializePublicOpportunity } from "@/lib/activations/serialize";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export async function GET() {
  const rows = await prisma.activation_opportunities.findMany({
    where: { phase: { in: ["OPPORTUNITY", "LIVE"] } },
    orderBy: [{ proposedDay: "asc" }, { name: "asc" }],
    take: 100,
  });
  return NextResponse.json({
    success: true,
    opportunities: rows.map(serializePublicOpportunity),
  });
}