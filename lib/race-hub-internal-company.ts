import { prisma } from "@/lib/prisma";
import { publishedRaceWhere } from "@/lib/gofast-publishing";

/**
 * Resolve active race_registry for GoFastCompany races.id (companyRaceId).
 * Same lookup intent as public resolve-by-company-race, with id fallback like race-registry/update.
 */
export async function resolveActiveRaceByCompanyRaceId(companyRaceId: string) {
  const id = companyRaceId.trim();
  let race = await prisma.race_registry.findFirst({
    where: publishedRaceWhere({
      companyRaceId: id,
      parentRaceId: null,
    }),
  });
  if (!race) {
    race = await prisma.race_registry.findFirst({
      where: publishedRaceWhere({ id }),
    });
  }
  return race;
}
