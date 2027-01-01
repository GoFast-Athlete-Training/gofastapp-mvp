import { put } from "@vercel/blob";
import { registerGofastPublicImageUpload } from "@/lib/gofast-public-images/register-upload";
import type { GofastPublicImageKind } from "@prisma/client";
import type { GofastPublicImagePrimaryUse } from "@prisma/client";
import type { GofastPublicImageType } from "@prisma/client";
import { primaryUseFromLegacyKind } from "@/lib/gofast-public-images/primary-use";
import { normalizeImageTitle } from "@/lib/gofast-public-images/meta";

const IMAGE_MAX_BYTES = 5 * 1024 * 1024;

export type UploadGofastPublicImageParams = {
  file: File;
  title: string;
  primaryUse?: GofastPublicImagePrimaryUse | null;
  imageType?: GofastPublicImageType | null;
  description?: string | null;
  photoCredit?: string | null;
  tags?: unknown;
  kind?: GofastPublicImageKind | null;
  pathnamePrefix?: string;
  uploadedByStaffId?: string | null;
};

export async function uploadGofastPublicImage(params: UploadGofastPublicImageParams) {
  const { file, uploadedByStaffId } = params;
  const title = normalizeImageTitle(params.title);
  if (!title) throw new Error("title is required");

  if (!file.type.startsWith("image/")) {
    throw new Error("File must be an image");
  }
  if (file.size > IMAGE_MAX_BYTES) {
    throw new Error("File size must be less than 5MB");
  }

  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) {
    throw new Error("BLOB_READ_WRITE_TOKEN not configured");
  }

  const primaryUse =
    params.primaryUse ?? primaryUseFromLegacyKind(params.kind ?? null) ?? null;

  const prefix =
    params.pathnamePrefix?.trim() ||
    (primaryUse === "race" || params.kind === "race_header"
      ? "public-images/race"
      : "public-images/library");

  const blob = await put(`${prefix}/${file.name}`, file, {
    access: "public",
    addRandomSuffix: true,
    token,
  });

  return registerGofastPublicImageUpload({
    title,
    url: blob.url,
    blobPathname: blob.pathname,
    contentType: file.type,
    sizeBytes: file.size,
    uploadedByStaffId,
    kind: params.kind ?? null,
    primaryUse,
    imageType: params.imageType ?? null,
    description: params.description,
    photoCredit: params.photoCredit,
    tags: params.tags,
    sourceUrl: blob.url,
  });
}