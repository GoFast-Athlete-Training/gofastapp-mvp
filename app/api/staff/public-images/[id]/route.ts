export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";
import { parseGofastPublicImagePrimaryUse } from "@/lib/gofast-public-images/primary-use";
import { parseGofastPublicImageType } from "@/lib/gofast-public-images/image-type";
import {
  normalizeImageTitle,
  normalizePhotoCredit,
  parseImageTags,
} from "@/lib/gofast-public-images/meta";
import { publicImageContentUrl } from "@/lib/gofast-public-images/public-url";
import { NextRequest, NextResponse } from "next/server";

/** PATCH /api/staff/public-images/[id] — edit searchable metadata (slug is immutable) */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const authError = await assertStaffBearerAuth(request);
  if (authError) return authError;

  const { id } = await context.params;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const existing = await prisma.gofast_public_images.findUnique({
    where: { id },
    select: { id: true, slug: true },
  });
  if (!existing) {
    return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  }

  const title =
    body.title !== undefined ? normalizeImageTitle(body.title) : undefined;
  if (title !== undefined && !title) {
    return NextResponse.json({ success: false, error: "title cannot be empty" }, { status: 400 });
  }

  const focusX =
    body.focusX === null || body.focusX === undefined
      ? body.focusX === null
        ? null
        : undefined
      : typeof body.focusX === "number" && Number.isFinite(body.focusX)
        ? Math.min(1, Math.max(0, body.focusX))
        : undefined;

  const focusY =
    body.focusY === null || body.focusY === undefined
      ? body.focusY === null
        ? null
        : undefined
      : typeof body.focusY === "number" && Number.isFinite(body.focusY)
        ? Math.min(1, Math.max(0, body.focusY))
        : undefined;

  const row = await prisma.gofast_public_images.update({
    where: { id },
    data: {
      ...(title !== undefined ? { title } : {}),
      ...(body.description !== undefined
        ? { description: typeof body.description === "string" ? body.description.trim() : "" }
        : {}),
      ...(body.photoCredit !== undefined
        ? { photoCredit: normalizePhotoCredit(body.photoCredit) }
        : {}),
      ...(body.tags !== undefined ? { tags: parseImageTags(body.tags) } : {}),
      ...(body.primaryUse !== undefined
        ? { primaryUse: parseGofastPublicImagePrimaryUse(body.primaryUse) }
        : {}),
      ...(body.imageType !== undefined
        ? { imageType: parseGofastPublicImageType(body.imageType) }
        : {}),
      ...(focusX !== undefined ? { focusX } : {}),
      ...(focusY !== undefined ? { focusY } : {}),
      updatedAt: new Date(),
    },
    select: { id: true, slug: true, title: true },
  });

  return NextResponse.json({
    success: true,
    image: {
      id: row.id,
      slug: row.slug,
      title: row.title,
      photoUrl: publicImageContentUrl(row.slug),
    },
  });
}