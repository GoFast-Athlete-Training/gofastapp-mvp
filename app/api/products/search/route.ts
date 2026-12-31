export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import {
  parseSearchDomainParam,
  searchProductsInDomain,
} from "@/lib/product-catalog/athlete-search";
import { requireAthleteFromBearer } from "@/lib/training/require-athlete";

export async function GET(request: NextRequest) {
  const auth = await requireAthleteFromBearer(request);
  if ("error" in auth) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  try {
    const domain = parseSearchDomainParam(request.nextUrl.searchParams.get("domain"));
    const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
    const limit = Number.parseInt(request.nextUrl.searchParams.get("limit") ?? "25", 10) || 25;

    if (!domain) {
      return NextResponse.json(
        { success: false, error: "domain is required (shoes, apparel, nutrition, electronics, accessories, recovery)" },
        { status: 400 },
      );
    }
    if (q.length < 2) {
      return NextResponse.json(
        { success: false, error: "q must be at least 2 characters" },
        { status: 400 },
      );
    }

    const results = await searchProductsInDomain(domain, q, limit);
    return NextResponse.json({ success: true, domain, q, results });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Server error";
    console.error("GET /api/products/search", e);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}