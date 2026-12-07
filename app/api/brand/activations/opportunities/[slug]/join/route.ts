export const dynamic = "force-dynamic";

import { claimOpportunityForBrand } from "@/lib/activations/claim-handlers";
import {
  assertBrandBearerAuth,
  getForwardedBrandId,
  getForwardedBrandUserId,
} from "@/lib/sponsorship/brand-partnership-auth";
import { NextRequest, NextResponse } from "next/server";

/** Legacy path — forwards to claim-on-parent (no fork row). */
export async function POST(request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const authError = await assertBrandBearerAuth(request);
  if (authError) return authError;

  const companyId = getForwardedBrandId(request);
  const brandUserId = getForwardedBrandUserId(request);
  if (!companyId || !brandUserId) {
    return NextResponse.json({ success: false, error: "Missing brand scope" }, { status: 400 });
  }

  const { slug } = await context.params;
  const displayName =
    request.headers.get("x-gofast-brand-company-name")?.trim() || "Brand";

  return claimOpportunityForBrand(companyId, brandUserId, slug, displayName);
}