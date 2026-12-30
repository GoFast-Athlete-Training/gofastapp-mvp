export const dynamic = "force-dynamic";

import { uploadGofastPublicImage } from "@/lib/gofast-public-images/blob-upload";
import { parseGofastPublicImageKind } from "@/lib/gofast-public-images/kind";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";
import { NextRequest, NextResponse } from "next/server";

/** POST /api/staff/public-images/upload — Blob put + Prod library row (kind required). */
export async function POST(request: NextRequest) {
  const authError = await assertStaffBearerAuth(request);
  if (authError) return authError;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid form data" }, { status: 400 });
  }

  const file = formData.get("file") as File | null;
  if (!file) {
    return NextResponse.json({ success: false, error: "file is required" }, { status: 400 });
  }

  const kind =
    parseGofastPublicImageKind(formData.get("kind")) ??
    parseGofastPublicImageKind(request.nextUrl.searchParams.get("kind"));
  if (!kind) {
    return NextResponse.json(
      { success: false, error: "kind must be race_header or public_header" },
      { status: 400 },
    );
  }

  const staffId = request.headers.get("x-gofast-staff-id")?.trim() || null;

  try {
    const url = await uploadGofastPublicImage({
      file,
      kind,
      pathnamePrefix: kind === "race_header" ? "public-images/race-headers" : "public-images/headers",
      uploadedByStaffId: staffId,
    });
    return NextResponse.json({ success: true, url });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upload failed";
    const status = message.includes("configured") ? 500 : 400;
    return NextResponse.json({ success: false, error: message }, { status });
  }
}