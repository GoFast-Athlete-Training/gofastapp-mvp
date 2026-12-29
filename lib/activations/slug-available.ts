import { prisma } from "@/lib/prisma";

export async function activationSlugTaken(slug: string): Promise<boolean> {
  const trimmed = slug.trim();
  if (!trimmed) return true;
  const hit = await prisma.runhuddle_activations.findUnique({
    where: { slug: trimmed },
    select: { id: true },
  });
  return Boolean(hit);
}