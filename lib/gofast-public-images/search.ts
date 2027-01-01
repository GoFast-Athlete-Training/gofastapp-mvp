import { prisma } from "@/lib/prisma";
import { isStaffLibraryRow } from "@/lib/gofast-public-images/meta";
import { publicImageContentUrl } from "@/lib/gofast-public-images/public-url";
import type { GofastPublicImagePrimaryUse, GofastPublicImageType } from "@prisma/client";

export type PublicImageCard = {
  id: string;
  title: string;
  description: string;
  photoCredit: string;
  tags: string[];
  slug: string;
  primaryUse: GofastPublicImagePrimaryUse | null;
  imageType: GofastPublicImageType | null;
  photoUrl: string;
  width: number | null;
  height: number | null;
};

function toCard(row: {
  id: string;
  title: string;
  description: string;
  photoCredit: string;
  tags: string[];
  slug: string;
  primaryUse: GofastPublicImagePrimaryUse | null;
  imageType: GofastPublicImageType | null;
  width: number | null;
  height: number | null;
}): PublicImageCard {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    photoCredit: row.photoCredit,
    tags: row.tags,
    slug: row.slug,
    primaryUse: row.primaryUse,
    imageType: row.imageType,
    photoUrl: publicImageContentUrl(row.slug),
    width: row.width,
    height: row.height,
  };
}

const cardSelect = {
  id: true,
  title: true,
  description: true,
  photoCredit: true,
  tags: true,
  slug: true,
  primaryUse: true,
  imageType: true,
  width: true,
  height: true,
  kind: true,
  uploadedByStaffId: true,
} as const;

export async function searchGofastPublicImages(params: {
  q?: string;
  primaryUse?: GofastPublicImagePrimaryUse | null;
  imageType?: GofastPublicImageType | null;
  limit?: number;
}): Promise<PublicImageCard[]> {
  const q = params.q?.trim() ?? "";
  const take = Math.min(Math.max(params.limit ?? 20, 1), 40);

  const rows = await prisma.gofast_public_images.findMany({
    where: {
      ...(params.primaryUse ? { primaryUse: params.primaryUse } : {}),
      ...(params.imageType ? { imageType: params.imageType } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: "insensitive" } },
              { description: { contains: q, mode: "insensitive" } },
              { photoCredit: { contains: q, mode: "insensitive" } },
              { tags: { has: q.toLowerCase() } },
              { slug: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: { updatedAt: "desc" },
    take: take * 3,
    select: cardSelect,
  });

  return rows
    .filter((r) => isStaffLibraryRow(r))
    .slice(0, take)
    .map((r) => toCard(r));
}

export async function getPublicImageBySlug(slug: string) {
  const clean = slug.trim();
  if (!clean) return null;
  return prisma.gofast_public_images.findUnique({
    where: { slug: clean },
    select: {
      id: true,
      slug: true,
      url: true,
      contentType: true,
      width: true,
      height: true,
      focusX: true,
      focusY: true,
    },
  });
}