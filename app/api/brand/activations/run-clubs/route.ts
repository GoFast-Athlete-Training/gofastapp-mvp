export const dynamic = "force-dynamic";

import { searchRunClubsForActivation } from "@/lib/activations/run-club-search";
import { assertBrandBearerAuth } from "@/lib/sponsorship/brand-partnership-auth";
import { NextRequest } from "next/server";

/** GET /api/brand/activations/run-clubs?q= — club picker for brand create wizard. */
export async function GET(request: NextRequest) {
  const authError = await assertBrandBearerAuth(request);
  if (authError) return authError;
  return searchRunClubsForActivation(request.nextUrl.searchParams.get("q") ?? "");
}
