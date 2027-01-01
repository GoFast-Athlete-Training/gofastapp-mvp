export const dynamic = "force-dynamic";

import { uploadOwnerLogoFile } from "@/lib/gofast-logos/registry";
import { parseGofastLogoOwnerKind } from "@/lib/gofast-logos/parse-owner-kind";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";
import { NextRequest, NextResponse } from "next/server";

/** POST /api/staff/logos/upload — deliberate staff logo replace */
export async function POST(request: NextRequest) {
  const authError = await assertStaffBearerAuth(request);
  if (authError) return authError;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid form data" }, { status: 400 });
  }

  const ownerKind = parseGofastLogoOwnerKind(formData.get("ownerKind"));
  const ownerId = (formData.get("ownerId") as string | null)?.trim();
  const slug = (formData.get("slug") as string | null)?.trim();
  const file = formData.get("file") as File | null;

  if (!ownerKind || !ownerId || !slug || !file) {
    return NextResponse.json(
      { success: false, error: "ownerKind, ownerId, slug, and file are required" },
      { status: 400 },
    );
  }

  const staffId = request.headers.get("x-gofast-staff-id")?.trim() || null;

  try {
    const { lookupUrl } = await uploadOwnerLogoFile({
      ownerKind,
      ownerId,
      slug,
      file,
      updatedByStaffId: staffId,
    });
    return NextResponse.json({ success: true, url: lookupUrl });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upload failed";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}