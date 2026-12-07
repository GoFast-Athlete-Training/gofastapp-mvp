export const dynamic = "force-dynamic";

import { joinOpportunityForCompany } from "@/lib/activations/brand-catalog-handlers";
import {
  assertBrandBearerAuth,
  getForwardedBrandId,
  getForwardedBrandUserId,
} from "@/lib/sponsorship/brand-partnership-auth";
import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const authError = await assertBrandBearerAuth(request);
  if (authError) return authError;

  const companyId = getForwardedBrandId(request);
  const brandUserId = getForwardedBrandUserId(request);
  if (!companyId || !brandUserId) {
    return NextResponse.json({ success: false, error: "Missing brand scope" }, { status: 400 });
  }

  const { slug } = await context.params;
  const companyDisplayName = request.headers.get("x-gofast-brand-company-name");
  const companySlug = request.headers.get("x-gofast-brand-company-slug");

  return joinOpportunityForCompany(
    companyId,
    brandUserId,
    slug,
    companySlug,
    companyDisplayName,
  );
}