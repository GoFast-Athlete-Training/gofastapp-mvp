import { prisma } from "@/lib/prisma";

export async function assertProdBrandExists(
  brandId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const row = await prisma.brands.findUnique({
    where: { id: brandId },
    select: { id: true },
  });
  if (!row) {
    return { ok: false, error: `Unknown brandId: ${brandId}` };
  }
  return { ok: true };
}