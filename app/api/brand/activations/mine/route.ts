export const dynamic = "force-dynamic";

import {
  createBrandActivationForCompany,
  listBrandActivationsForCompany,
} from "@/lib/activations/brand-catalog-handlers";
import {
  assertBrandBearerAuth,
  getForwardedBrandId,
  getForwardedBrandUserId,
} from "@/lib/sponsorship/brand-partnership-auth";
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const authError = await assertBrandBearerAuth(request);
  if (authError) return authError;

  const companyId = getForwardedBrandId(request);
  if (!companyId) {
    return NextResponse.json({ success: false, error: "Missing brand scope" }, { status: 400 });
  }
  return listBrandActivationsForCompany(companyId);
}

export async function POST(request: NextRequest) {
  const authError = await assertBrandBearerAuth(request);
  if (authError) return authError;

  const companyId = getForwardedBrandId(request);
  const brandUserId = getForwardedBrandUserId(request);
  if (!companyId || !brandUserId) {
    return NextResponse.json({ success: false, error: "Missing brand scope" }, { status: 400 });
  }

  const companyDisplayName = request.headers.get("x-gofast-brand-company-name");
  const companySlug = request.headers.get("x-gofast-brand-company-slug");

  return createBrandActivationForCompany(
    companyId,
    brandUserId,
    request,
    companyDisplayName,
    companySlug,
  );
}