import { put } from "@vercel/blob";
import type { GofastPublicImageKind } from "@prisma/client";
import { registerGofastPublicImageUpload } from "@/lib/gofast-public-images/register-upload";

const IMAGE_MAX_BYTES = 5 * 1024 * 1024;

export async function uploadGofastPublicImage(params: {
  file: File;
  kind: GofastPublicImageKind;
  pathnamePrefix: string;
  uploadedByStaffId?: string | null;
}) {
  const { file, kind, pathnamePrefix, uploadedByStaffId } = params;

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

  const blob = await put(`${pathnamePrefix}/${file.name}`, file, {
    access: "public",
    addRandomSuffix: true,
    token,
  });

  await registerGofastPublicImageUpload({
    kind,
    url: blob.url,
    blobPathname: blob.pathname,
    contentType: file.type,
    sizeBytes: file.size,
    uploadedByStaffId,
  });

  return blob.url;
}