import { prisma } from '@/lib/prisma';
import { athleteHasProductRole } from '@/lib/athlete-product-roles';

/** Coach designation: product role (canonical) or legacy isCoach flag during migration. */
export async function athleteHasCoachDesignation(athleteId: string): Promise<boolean> {
  if (await athleteHasProductRole(athleteId, 'COACH')) {
    return true;
  }
  const row = await prisma.athlete.findUnique({
    where: { id: athleteId },
    select: { isCoach: true },
  });
  return Boolean(row?.isCoach);
}
