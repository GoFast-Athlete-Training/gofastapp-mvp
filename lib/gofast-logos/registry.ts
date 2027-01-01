import { put } from "@vercel/blob";
import type { GofastLogoOwnerKind } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ownerLogoContentUrl, isOwnerLogoLookupUrl } from "@/lib/gofast-logos/public-url";

export function isHttpImageUrl(value: string | null | undefined): boolean {
  return typeof value === "string" && /^https?:\/\//i.test(value.trim());
}

async function stampOwnerLogoColumn(
  ownerKind: GofastLogoOwnerKind,
  ownerId: string,
  lookupUrl: string,
) {
  switch (ownerKind) {
    case "race":
      await prisma.race_registry.updateMany({
        where: { id: ownerId },
        data: { logoUrl: lookupUrl, updatedAt: new Date() },
      });
      break;
    case "club":
      await prisma.run_clubs.updateMany({
        where: { id: ownerId },
        data: { logoUrl: lookupUrl, updatedAt: new Date() },
      });
      break;
    case "brand":
      await prisma.brands.updateMany({
        where: { id: ownerId },
        data: { logoUrl: lookupUrl, updatedAt: new Date() },
      });
      break;
    case "charity":
      await prisma.charities.updateMany({
        where: { id: ownerId },
        data: { charityLogo: lookupUrl, updatedAt: new Date() },
      });
      break;
    default:
      break;
  }
}

/** Import/sync — fill only when no registry row exists. */
export async function adoptOwnerLogo(input: {
  ownerKind: GofastLogoOwnerKind;
  ownerId: string;
  slug: string;
  incomingUrl?: string | null;
}): Promise<string | null> {
  const slug = input.slug.trim();
  const ownerId = input.ownerId.trim();
  if (!slug || !ownerId) return null;
  const lookup = ownerLogoContentUrl(input.ownerKind, slug);

  const existing = await prisma.gofast_logos.findUnique({
    where: {
      ownerKind_ownerId: { ownerKind: input.ownerKind, ownerId },
    },
  });
  if (existing) {
    if (existing.slug !== slug) {
      const taken = await prisma.gofast_logos.findUnique({
        where: {
          ownerKind_slug: { ownerKind: input.ownerKind, slug },
        },
        select: { ownerId: true },
      });
      if (!taken || taken.ownerId === ownerId) {
        await prisma.gofast_logos.update({
          where: { id: existing.id },
          data: { slug },
        });
      }
    }
    await stampOwnerLogoColumn(input.ownerKind, ownerId, lookup);
    return lookup;
  }

  const incoming = input.incomingUrl?.trim() || "";
  if (!isHttpImageUrl(incoming) || isOwnerLogoLookupUrl(input.ownerKind, incoming)) {
    return null;
  }

  const taken = await prisma.gofast_logos.findUnique({
    where: { ownerKind_slug: { ownerKind: input.ownerKind, slug } },
    select: { ownerId: true },
  });
  if (taken && taken.ownerId !== ownerId) return null;

  await prisma.gofast_logos.create({
    data: {
      ownerKind: input.ownerKind,
      ownerId,
      slug,
      storageUrl: incoming,
      sourceUrl: incoming,
    },
  });
  await stampOwnerLogoColumn(input.ownerKind, ownerId, lookup);
  return lookup;
}

/** Staff replace — overwrites blob storage; lookup URL on owner stays stable. */
export async function replaceOwnerLogoStorage(input: {
  ownerKind: GofastLogoOwnerKind;
  ownerId: string;
  slug: string;
  storageUrl: string;
  sourceUrl?: string | null;
  format?: string | null;
  width?: number | null;
  height?: number | null;
  updatedByStaffId?: string | null;
}): Promise<{ lookupUrl: string }> {
  const lookup = ownerLogoContentUrl(input.ownerKind, input.slug.trim());
  const storageUrl = input.storageUrl.trim();
  if (!isHttpImageUrl(storageUrl) || isOwnerLogoLookupUrl(input.ownerKind, storageUrl)) {
    throw new Error("Logo storage must be an image URL");
  }

  const existing = await prisma.gofast_logos.findUnique({
    where: {
      ownerKind_ownerId: {
        ownerKind: input.ownerKind,
        ownerId: input.ownerId,
      },
    },
  });

  if (existing) {
    await prisma.gofast_logos.update({
      where: { id: existing.id },
      data: {
        storageUrl,
        sourceUrl: input.sourceUrl?.trim() || storageUrl,
        format: input.format?.trim() || null,
        width: input.width ?? null,
        height: input.height ?? null,
        updatedByStaffId: input.updatedByStaffId ?? null,
        ...(existing.slug !== input.slug.trim() ? { slug: input.slug.trim() } : {}),
      },
    });
  } else {
    await prisma.gofast_logos.create({
      data: {
        ownerKind: input.ownerKind,
        ownerId: input.ownerId,
        slug: input.slug.trim(),
        storageUrl,
        sourceUrl: input.sourceUrl?.trim() || storageUrl,
        format: input.format?.trim() || null,
        width: input.width ?? null,
        height: input.height ?? null,
        updatedByStaffId: input.updatedByStaffId ?? null,
      },
    });
  }

  await stampOwnerLogoColumn(input.ownerKind, input.ownerId, lookup);
  return { lookupUrl: lookup };
}

export async function getOwnerLogoStorageBySlug(
  ownerKind: GofastLogoOwnerKind,
  slug: string,
): Promise<string | null> {
  const row = await prisma.gofast_logos.findUnique({
    where: { ownerKind_slug: { ownerKind, slug: slug.trim() } },
    select: { storageUrl: true },
  });
  return row?.storageUrl?.trim() || null;
}

export async function uploadOwnerLogoFile(input: {
  ownerKind: GofastLogoOwnerKind;
  ownerId: string;
  slug: string;
  file: File;
  updatedByStaffId?: string | null;
}) {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) throw new Error("BLOB_READ_WRITE_TOKEN not configured");
  if (!input.file.type.startsWith("image/")) throw new Error("File must be an image");
  if (input.file.size > 5 * 1024 * 1024) throw new Error("File size must be less than 5MB");

  const path = `logos/${input.ownerKind}/${input.slug.trim()}/${input.file.name}`;
  const blob = await put(path, input.file, {
    access: "public",
    addRandomSuffix: true,
    token,
  });

  return replaceOwnerLogoStorage({
    ownerKind: input.ownerKind,
    ownerId: input.ownerId,
    slug: input.slug,
    storageUrl: blob.url,
    sourceUrl: blob.url,
    format: input.file.type.replace("image/", "") || null,
    updatedByStaffId: input.updatedByStaffId,
  });
}