import { prisma } from "@/lib/prisma";

export async function activationSlugTaken(slug: string): Promise<boolean> {
  const trimmed = slug.trim();
  if (!trimmed) return true;
  const [opp, brand, club] = await Promise.all([
    prisma.activation_opportunities.findUnique({ where: { slug: trimmed }, select: { id: true } }),
    prisma.brand_activations.findUnique({ where: { slug: trimmed }, select: { id: true } }),
    prisma.club_activations.findUnique({ where: { slug: trimmed }, select: { id: true } }),
  ]);
  return Boolean(opp || brand || club);
}