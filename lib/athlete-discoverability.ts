import type { Prisma } from '@prisma/client';

/** Athletes eligible for Find Athletes browse (not click-through / run roster). */
export const athleteDirectoryDiscoverableWhere: Prisma.AthleteWhereInput = {
  profileDiscoverability: 'PUBLIC',
  gofastHandle: { not: null },
  NOT: { gofastHandle: '' },
};