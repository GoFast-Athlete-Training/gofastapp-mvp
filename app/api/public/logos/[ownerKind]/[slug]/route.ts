export const dynamic = "force-dynamic";

import { parseGofastLogoOwnerKind } from "@/lib/gofast-logos/parse-owner-kind";
import { getOwnerLogoStorageBySlug } from "@/lib/gofast-logos/registry";
import { NextRequest, NextResponse } from "next/server";

/** GET /api/public/logos/[ownerKind]/[slug] — JSON storage pointer for contentpublic */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ ownerKind: string; slug: string }> },
) {
  const { ownerKind: ownerKindRaw, slug } = await context.params;
  const ownerKind = parseGofastLogoOwnerKind(ownerKindRaw);
  if (!ownerKind) {
    return NextResponse.json({ success: false, error: "Invalid owner kind" }, { status: 400 });
  }

  const storageUrl = await getOwnerLogoStorageBySlug(ownerKind, slug);
  if (!storageUrl) {
    return NextResponse.json({ success: false, storageUrl: null }, { status: 404 });
  }

  return NextResponse.json({ success: true, storageUrl });
}