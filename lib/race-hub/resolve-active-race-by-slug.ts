import { prisma } from "@/lib/prisma";
import { isRaceRegistryUuid } from "@/lib/race-hub-urls";
import { publishedRaceWhere } from "@/lib/gofast-publishing";

/** Resolve published race_registry by public slug or registry UUID. */
export async function resolveActiveRaceBySlugOrId(raw: string) {
  const slug = raw?.trim();
  if (!slug) return null;

  if (isRaceRegistryUuid(slug)) {
    const byId = await prisma.race_registry.findFirst({
      where: publishedRaceWhere({ id: slug }),
    });
    if (byId) return byId;
  }

  const exact = await prisma.race_registry.findFirst({
    where: publishedRaceWhere({ slug }),
  });
  if (exact) return exact;

  return prisma.race_registry.findFirst({
    where: publishedRaceWhere({
      slug: { equals: slug, mode: "insensitive" },
    }),
  });
}