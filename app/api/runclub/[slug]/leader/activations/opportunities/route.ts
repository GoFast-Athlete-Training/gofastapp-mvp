export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { fetchPublicOpportunities } from "@/lib/activations/brand-engage";
import { leaderAuthFailureResponse, requireRunClubLeader } from "@/lib/run-club-leader-auth";

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireRunClubLeader(request, { slug });
  if ("error" in auth) return leaderAuthFailureResponse(auth);

  const opportunities = await fetchPublicOpportunities();
  return NextResponse.json({ success: true, opportunities });
}
