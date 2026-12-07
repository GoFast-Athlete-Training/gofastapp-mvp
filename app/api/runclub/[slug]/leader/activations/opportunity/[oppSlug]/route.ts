export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { fetchPublicOpportunityBySlug } from "@/lib/activations/brand-engage";
import { leaderAuthFailureResponse, requireRunClubLeader } from "@/lib/run-club-leader-auth";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string; oppSlug: string }> },
) {
  const { slug, oppSlug } = await params;
  const auth = await requireRunClubLeader(request, { slug });
  if ("error" in auth) return leaderAuthFailureResponse(auth);

  const opportunity = await fetchPublicOpportunityBySlug(oppSlug);
  if (!opportunity) {
    return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ success: true, opportunity });
}
