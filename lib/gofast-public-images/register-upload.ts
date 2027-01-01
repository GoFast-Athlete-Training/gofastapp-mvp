import type { GofastPublicImageKind, GofastPublicImagePrimaryUse } from "@prisma/client";
import type { GofastPublicImageType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  normalizeImageTitle,
  normalizePhotoCredit,
  parseImageTags,
  uniquePublicImageSlug,
} from "@/lib/gofast-public-images/meta";
import { primaryUseFromLegacyKind } from "@/lib/gofast-public-images/primary-use";
import { legacyKindFromPrimaryUse } from "@/lib/gofast-public-images/kind";
import { publicImageContentUrl } from "@/lib/gofast-public-images/public-url";

export type RegisterPublicImageInput = {
  title: string;
  url: string;
  slug?: string | null;
  primaryUse?: GofastPublicImagePrimaryUse | null;
  imageType?: GofastPublicImageType | null;
  description?: string | null;
  photoCredit?: string | null;
  tags?: unknown;
  sourceUrl?: string | null;
  blobPathname?: string | null;
  contentType?: string | null;
  sizeBytes?: number | null;
  width?: number | null;
  height?: number | null;
  focusX?: number | null;
  focusY?: number | null;
  uploadedByStaffId?: string | null;
  /** Legacy kind when callers still pass it */
  kind?: GofastPublicImageKind | null;
};

export type RegisteredPublicImage = {
  id: string;
  slug: string;
  photoUrl: string;
  url: string;
};

/** Upsert library row by canonical blob URL so pointers are not orphaned. */
export async function registerGofastPublicImageUpload(
  input: RegisterPublicImageInput,
): Promise<RegisteredPublicImage> {
  const url = input.url.trim();
  if (!url) throw new Error("url required");

  const title = normalizeImageTitle(input.title);
  if (!title) throw new Error("title is required");

  const primaryUse =
    input.primaryUse ??
    primaryUseFromLegacyKind(input.kind ?? null) ??
    null;
  const kind = input.kind ?? legacyKindFromPrimaryUse(primaryUse);

  const existing = await prisma.gofast_public_images.findUnique({
    where: { url },
    select: { id: true, slug: true },
  });

  const slug =
    input.slug?.trim() ||
    existing?.slug ||
    (await uniquePublicImageSlug(title));

  const data = {
    title,
    slug,
    primaryUse,
    imageType: input.imageType ?? null,
    kind,
    description: input.description?.trim() ?? "",
    photoCredit: normalizePhotoCredit(input.photoCredit),
    tags: parseImageTags(input.tags),
    sourceUrl: input.sourceUrl?.trim() || null,
    ...(input.blobPathname ? { blobPathname: input.blobPathname } : {}),
    ...(input.contentType ? { contentType: input.contentType } : {}),
    ...(input.sizeBytes != null ? { sizeBytes: input.sizeBytes } : {}),
    ...(input.width != null ? { width: input.width } : {}),
    ...(input.height != null ? { height: input.height } : {}),
    ...(input.focusX != null ? { focusX: input.focusX } : {}),
    ...(input.focusY != null ? { focusY: input.focusY } : {}),
    ...(input.uploadedByStaffId ? { uploadedByStaffId: input.uploadedByStaffId } : {}),
    updatedAt: new Date(),
  };

  const row = existing
    ? await prisma.gofast_public_images.update({
        where: { id: existing.id },
        data,
        select: { id: true, slug: true, url: true },
      })
    : await prisma.gofast_public_images.create({
        data: { url, ...data },
        select: { id: true, slug: true, url: true },
      });

  return {
    id: row.id,
    slug: row.slug,
    url: row.url,
    photoUrl: publicImageContentUrl(row.slug),
  };
}