export const dynamic = "force-dynamic";

import { claimOpportunityForClub } from "@/lib/activations/claim-handlers";
import { leaderAuthFailureResponse, requireRunClubLeader } from "@/lib/run-club-leader-auth";
import { NextResponse } from "next/server";

/** Legacy path — claim on shared Run Huddle activation row. */
export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireRunClubLeader(request, { slug });
  if ("error" in auth) return leaderAuthFailureResponse(auth);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
  }

  const opportunitySlug = typeof body.opportunitySlug === "string" ? body.opportunitySlug.trim() : "";
  if (!opportunitySlug) {
    return NextResponse.json({ success: false, error: "opportunitySlug is required" }, { status: 400 });
  }

  return claimOpportunityForClub(
    auth.club.id,
    auth.club.name,
    auth.athlete.id,
    opportunitySlug,
  );
}
