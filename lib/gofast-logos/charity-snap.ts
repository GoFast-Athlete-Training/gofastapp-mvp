import { prisma } from "@/lib/prisma";
import { ownerLogoContentUrl, isOwnerLogoLookupUrl } from "@/lib/gofast-logos/public-url";
import { isPublicBlobUrl } from "@/lib/gofast-logos/brand-snap";

/** Prefer stable charity logo lookup when registry exists; do not snap raw blob over lookup. */
export async function resolveCharityLogoUrlForSnap(
  charityId: string,
  incomingLogo: string | null | undefined,
): Promise<string | null> {
  const incoming = incomingLogo?.trim() || null;
  const id = charityId.trim();
  if (!id) return incoming;

  const registry = await prisma.gofast_logos.findUnique({
    where: { ownerKind_ownerId: { ownerKind: "charity", ownerId: id } },
    select: { slug: true },
  });

  if (registry?.slug || id) {
    const lookup = ownerLogoContentUrl("charity", registry?.slug || id);
    if (incoming && isPublicBlobUrl(incoming) && !isOwnerLogoLookupUrl("charity", incoming)) {
      const existing = await prisma.charities.findUnique({
        where: { id },
        select: { charityLogo: true },
      });
      const current = existing?.charityLogo?.trim() || "";
      if (isOwnerLogoLookupUrl("charity", current)) return current;
    }
    return lookup;
  }

  return incoming;
}