import { prisma } from "@/lib/prisma";
import { generateCatalogueSlug } from "@/lib/training/catalogue-slug";

export async function allocateUniqueCatalogueSlug(
  baseName: string,
  client: Pick<typeof prisma, "workout_catalogue"> = prisma
): Promise<string> {
  const base = generateCatalogueSlug(baseName);
  let slug = base;
  let n = 2;
  while (
    await client.workout_catalogue.findFirst({
      where: { slug },
      select: { id: true },
    })
  ) {
    slug = `${base.slice(0, 70)}-${n}`;
    n += 1;
  }
  return slug;
}