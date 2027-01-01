import { prisma } from "@/lib/prisma";

function asString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return v ? v : null;
}

/** Prod canon: wire `raceSlug` (catalog key); persist `raceRegistryId` FK + snap name. */
export async function activationRaceLinkFromBody(
  body: Record<string, unknown>,
): Promise<
  | { ok: true; raceRegistryId: string | null; snapRaceName: string | null }
  | { ok: false; error: string }
> {
  const raceSlug = asString(body.raceSlug);
  const snapRaceName = asString(body.snapRaceName);
  const explicitId = asString(body.raceRegistryId);

  if (raceSlug) {
    const race = await prisma.race_registry.findUnique({
      where: { slug: raceSlug },
      select: { id: true, name: true },
    });
    if (!race) {
      return { ok: false, error: `No race_registry row for slug "${raceSlug}"` };
    }
    return {
      ok: true,
      raceRegistryId: race.id,
      snapRaceName: snapRaceName ?? race.name,
    };
  }

  if (explicitId) {
    const race = await prisma.race_registry.findUnique({
      where: { id: explicitId },
      select: { id: true, name: true },
    });
    if (!race) {
      return { ok: false, error: `Unknown raceRegistryId "${explicitId}"` };
    }
    return {
      ok: true,
      raceRegistryId: race.id,
      snapRaceName: snapRaceName ?? race.name,
    };
  }

  return { ok: true, raceRegistryId: null, snapRaceName };
}