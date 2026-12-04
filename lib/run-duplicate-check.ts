import type { PrismaClient } from "@prisma/client";

/**
 * Per-club run duplicate check (see SEED_BY_CATEGORY_DEEP_DIVE).
 * Match: same runClubId + (same normalized title + same calendar date) OR same webUrl.
 */
export type RunDuplicateCheckParams = {
  runClubId: string | null;
  title: string;
  runDay: string;
  webUrl?: string | null;
};

export async function findExistingRun(
  prisma: PrismaClient,
  params: RunDuplicateCheckParams
): Promise<{ id: string; title: string; runDay: string } | null> {
  const { runClubId, title, runDay, webUrl } = params;
  if (!runClubId) return null;

  const normalizedTitle = title.trim().toLowerCase();
  // Match by webUrl first if provided (one run per source URL per club)
  if (webUrl && webUrl.trim()) {
    const byUrl = await prisma.city_runs.findFirst({
      where: {
        runClubId,
        webUrl: { equals: webUrl.trim(), mode: "insensitive" },
      },
      select: { id: true, title: true, runDay: true },
    });
    if (byUrl) return byUrl;
  }

  // Match by title + same calendar day
  const runs = await prisma.city_runs.findMany({
    where: {
      runClubId,
      runDay,
    },
    select: { id: true, title: true, runDay: true },
  });
  for (const run of runs) {
    if (run.title.trim().toLowerCase() === normalizedTitle) return run;
  }
  return null;
}
