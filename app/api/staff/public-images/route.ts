export const dynamic = "force-dynamic";

import { searchGofastPublicImages } from "@/lib/gofast-public-images/search";
import { parseGofastPublicImagePrimaryUse } from "@/lib/gofast-public-images/primary-use";
import { parseGofastPublicImageType } from "@/lib/gofast-public-images/image-type";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";
import { NextRequest, NextResponse } from "next/server";

/** GET /api/staff/public-images — search the Prod image library */
export async function GET(request: NextRequest) {
  const authError = await assertStaffBearerAuth(request);
  if (authError) return authError;

  const sp = request.nextUrl.searchParams;
  const q = sp.get("q") ?? undefined;
  const primaryUse = parseGofastPublicImagePrimaryUse(sp.get("primaryUse"));
  const imageType = parseGofastPublicImageType(sp.get("imageType"));
  const limitRaw = Number(sp.get("limit") ?? "20");
  const limit = Number.isFinite(limitRaw) ? limitRaw : 20;

  const images = await searchGofastPublicImages({
    q,
    primaryUse,
    imageType,
    limit,
  });

  return NextResponse.json({ success: true, images });
}