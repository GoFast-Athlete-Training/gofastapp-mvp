/**
 * Scan Tempo catalogue rows that use interval-style distanceMeters in segmentPaceDist.
 *
 * Usage:
 *   npx tsx scripts/scan-tempo-catalogue-segments.ts
 *   npx tsx scripts/scan-tempo-catalogue-segments.ts --name=rolling
 */

import { prisma } from "../lib/prisma";

function readArg(name: string): string | null {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length).trim() || null : null;
}

async function main() {
  const nameFilter = readArg("name")?.toLowerCase() ?? null;

  const rows = await prisma.workout_catalogue.findMany({
    where: { workoutType: "Tempo" },
    select: {
      id: true,
      title: true,
      workoutBody: true,
    },
    orderBy: { title: "asc" },
  });

  const flagged = rows.filter((r) => {
    if (nameFilter && !r.title.toLowerCase().includes(nameFilter)) return false;
    return JSON.stringify(r.workoutBody ?? {}).includes("meters");
  });

  console.info("[scan-tempo-catalogue] tempo catalogue rows", {
    totalTempo: rows.length,
    usesDistanceMeters: flagged.length,
    nameFilter,
  });

  for (const row of flagged) {
    console.log(
      JSON.stringify({
        id: row.id,
        name: row.title,
        workoutBody: row.workoutBody,
      })
    );
  }

  if (flagged.length === 0) {
    console.info("No Tempo catalogues with distanceMeters found.");
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
