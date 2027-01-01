export const dynamic = "force-dynamic";

import { uploadGofastPublicImage } from "@/lib/gofast-public-images/blob-upload";
import { parseGofastPublicImageKind } from "@/lib/gofast-public-images/kind";
import { parseGofastPublicImagePrimaryUse } from "@/lib/gofast-public-images/primary-use";
import { parseGofastPublicImageType } from "@/lib/gofast-public-images/image-type";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";
import { NextRequest, NextResponse } from "next/server";

/** POST /api/staff/public-images/upload — Blob put + Prod library row */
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

  const title = (formData.get("title") as string | null)?.trim();
  if (!title) {
    return NextResponse.json({ success: false, error: "title is required" }, { status: 400 });
  }

  const kind =
    parseGofastPublicImageKind(formData.get("kind")) ??
    parseGofastPublicImageKind(request.nextUrl.searchParams.get("kind"));
  const primaryUse =
    parseGofastPublicImagePrimaryUse(formData.get("primaryUse")) ??
    parseGofastPublicImagePrimaryUse(request.nextUrl.searchParams.get("primaryUse"));
  const imageType = parseGofastPublicImageType(formData.get("imageType"));

  const staffId = request.headers.get("x-gofast-staff-id")?.trim() || null;

  try {
    const registered = await uploadGofastPublicImage({
      file,
      title,
      kind: kind ?? null,
      primaryUse: primaryUse ?? null,
      imageType,
      description: (formData.get("description") as string | null) ?? undefined,
      photoCredit: (formData.get("photoCredit") as string | null) ?? undefined,
      tags: formData.get("tags"),
      uploadedByStaffId: staffId,
    });
    return NextResponse.json({
      success: true,
      url: registered.photoUrl,
      slug: registered.slug,
      id: registered.id,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upload failed";
    const status = message.includes("configured") ? 500 : 400;
    return NextResponse.json({ success: false, error: message }, { status });
  }
}