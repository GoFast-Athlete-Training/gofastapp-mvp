export const dynamic = "force-dynamic";

import { BRAND_CHOOSE_LIFECYCLES } from "@/lib/activations/runhuddle-meta";
import { serializeStakeholderOpportunity } from "@/lib/activations/serialize";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

/** Brand choose-options list — staff-pushed activations on Prod. */
export async function GET() {
  const rows = await prisma.runhuddle_activations.findMany({
    where: {
      authorshipBoundary: "staffgenerated",
      lifecycle: { in: BRAND_CHOOSE_LIFECYCLES },
    },
    orderBy: [{ proposedDay: "asc" }, { name: "asc" }],
    take: 100,
  });
  return NextResponse.json({
    success: true,
    opportunities: rows.map(serializeStakeholderOpportunity),
  });
}