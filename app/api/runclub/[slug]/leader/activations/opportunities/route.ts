export const dynamic = "force-dynamic";

import { leaderAuthFailureResponse, requireRunClubLeader } from "@/lib/run-club-leader-auth";
import { NextResponse } from "next/server";

/** Retired — clubs do not browse a global Opportunities list. */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireRunClubLeader(request, { slug });
  if ("error" in auth) return leaderAuthFailureResponse(auth);

  return NextResponse.json(
    {
      success: false,
      error: "Club Opportunities browse is retired. Create or manage activations under My Activations.",
    },
    { status: 410 },
  );
}