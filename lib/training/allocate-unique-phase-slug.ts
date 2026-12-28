import { prisma } from "@/lib/prisma";
import { normalizeSlug } from "@/lib/training/plan-entity-slugs";

type PhaseSlugClient = {
  phase_preset: {
    findFirst: (args: {
      where: { slug: string };
      select: { id: true };
    }) => Promise<{ id: string } | null>;
  };
};

export async function allocateUniquePhaseSlug(
  baseName: string,
  client: PhaseSlugClient = prisma,
): Promise<string> {
  const base = normalizeSlug(baseName).slice(0, 80) || "phase";
  let slug = base;
  let n = 2;
  while (
    await client.phase_preset.findFirst({
      where: { slug },
      select: { id: true },
    })
  ) {
    slug = `${base.slice(0, 70)}-${n}`;
    n += 1;
  }
  return slug;
}

export function normalizePhaseSlugInput(raw: string): string {
  return normalizeSlug(raw).slice(0, 80);
}
