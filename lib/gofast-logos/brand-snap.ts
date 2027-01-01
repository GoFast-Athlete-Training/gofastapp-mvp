import { prisma } from "@/lib/prisma";
import type { GofastLogoOwnerKind } from "@prisma/client";
import { ownerLogoContentUrl, isOwnerLogoLookupUrl } from "@/lib/gofast-logos/public-url";

export function isPublicBlobUrl(value: string | null | undefined): boolean {
  const url = value?.trim() || "";
  if (!/^https?:\/\//i.test(url)) return false;
  try {
    return new URL(url).hostname.toLowerCase().endsWith(".public.blob.vercel-storage.com");
  } catch {
    return false;
  }
}

/** Prefer stable lookup URL on prod brand when registry exists; do not snap raw blob over lookup. */
export async function resolveBrandLogoUrlForSnap(
  brandId: string,
  slug: string | null | undefined,
  incomingLogoUrl: string | null | undefined,
): Promise<string | null> {
  const incoming = incomingLogoUrl?.trim() || null;
  const cleanSlug = slug?.trim() || "";

  const registry = await prisma.gofast_logos.findUnique({
    where: {
      ownerKind_ownerId: { ownerKind: "brand" satisfies GofastLogoOwnerKind, ownerId: brandId },
    },
    select: { slug: true },
  });

  if (registry?.slug || cleanSlug) {
    const lookup = ownerLogoContentUrl("brand", registry?.slug || cleanSlug);
    if (incoming && isPublicBlobUrl(incoming) && !isOwnerLogoLookupUrl("brand", incoming)) {
      const existing = await prisma.brands.findUnique({
        where: { id: brandId },
        select: { logoUrl: true },
      });
      const current = existing?.logoUrl?.trim() || "";
      if (isOwnerLogoLookupUrl("brand", current)) return current;
    }
    return lookup;
  }

  return incoming;
}