export const dynamic = "force-dynamic";

import { put } from "@vercel/blob";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";
import { assertSafePublicImageImportUrl } from "@/lib/gofast-public-images/safe-fetch-url";
import { registerGofastPublicImageUpload } from "@/lib/gofast-public-images/register-upload";
import { parseGofastPublicImagePrimaryUse } from "@/lib/gofast-public-images/primary-use";
import { parseGofastPublicImageType } from "@/lib/gofast-public-images/image-type";
import { normalizeImageTitle } from "@/lib/gofast-public-images/meta";
import { NextRequest, NextResponse } from "next/server";

/** POST /api/staff/public-images/import — copy remote image into Blob + library */
export async function POST(request: NextRequest) {
  const authError = await assertStaffBearerAuth(request);
  if (authError) return authError;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const sourceUrl = typeof body.sourceUrl === "string" ? body.sourceUrl : "";
  const title = normalizeImageTitle(body.title);
  if (!title) {
    return NextResponse.json({ success: false, error: "title is required" }, { status: 400 });
  }

  let parsedUrl: URL;
  try {
    parsedUrl = await assertSafePublicImageImportUrl(sourceUrl);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid source URL";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }

  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) {
    return NextResponse.json(
      { success: false, error: "BLOB_READ_WRITE_TOKEN not configured" },
      { status: 500 },
    );
  }

  const upstream = await fetch(parsedUrl.toString(), {
    cache: "no-store",
    headers: { "User-Agent": "GoFast-Image-Import/1.0" },
  });
  if (!upstream.ok) {
    return NextResponse.json(
      { success: false, error: `Could not fetch image (${upstream.status})` },
      { status: 400 },
    );
  }

  const contentType = upstream.headers.get("content-type") || "image/jpeg";
  if (!contentType.startsWith("image/")) {
    return NextResponse.json({ success: false, error: "URL did not return an image" }, { status: 400 });
  }

  const bytes = Buffer.from(await upstream.arrayBuffer());
  if (bytes.length > 5 * 1024 * 1024) {
    return NextResponse.json({ success: false, error: "Image is larger than 5MB" }, { status: 400 });
  }

  const staffId = request.headers.get("x-gofast-staff-id")?.trim() || null;
  const pathname = `public-images/import/${Date.now()}-${parsedUrl.pathname.split("/").pop() || "image"}`;

  const blob = await put(pathname, bytes, {
    access: "public",
    contentType,
    addRandomSuffix: true,
    token,
  });

  const registered = await registerGofastPublicImageUpload({
    title,
    url: blob.url,
    blobPathname: blob.pathname,
    contentType,
    sizeBytes: bytes.length,
    sourceUrl: parsedUrl.toString(),
    primaryUse: parseGofastPublicImagePrimaryUse(body.primaryUse),
    imageType: parseGofastPublicImageType(body.imageType),
    description: typeof body.description === "string" ? body.description : undefined,
    photoCredit: typeof body.photoCredit === "string" ? body.photoCredit : undefined,
    tags: body.tags,
    uploadedByStaffId: staffId,
  });

  return NextResponse.json({
    success: true,
    url: registered.photoUrl,
    slug: registered.slug,
    id: registered.id,
  });
}