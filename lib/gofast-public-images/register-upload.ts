import type { GofastPublicImageKind } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type RegisterPublicImageInput = {
  kind: GofastPublicImageKind;
  url: string;
  blobPathname?: string | null;
  contentType?: string | null;
  sizeBytes?: number | null;
  uploadedByStaffId?: string | null;
};

/** Upsert library row by canonical blob URL so pointers are not orphaned. */
export async function registerGofastPublicImageUpload(input: RegisterPublicImageInput) {
  const url = input.url.trim();
  if (!url) throw new Error("url required");

  const existing = await prisma.gofast_public_images.findUnique({
    where: { url },
    select: { id: true },
  });
  if (existing) {
    return prisma.gofast_public_images.update({
      where: { id: existing.id },
      data: {
        kind: input.kind,
        ...(input.blobPathname ? { blobPathname: input.blobPathname } : {}),
        ...(input.contentType ? { contentType: input.contentType } : {}),
        ...(input.sizeBytes != null ? { sizeBytes: input.sizeBytes } : {}),
        ...(input.uploadedByStaffId ? { uploadedByStaffId: input.uploadedByStaffId } : {}),
      },
    });
  }

  return prisma.gofast_public_images.create({
    data: {
      kind: input.kind,
      url,
      blobPathname: input.blobPathname?.trim() || null,
      contentType: input.contentType?.trim() || null,
      sizeBytes: input.sizeBytes ?? null,
      uploadedByStaffId: input.uploadedByStaffId?.trim() || null,
    },
  });
}