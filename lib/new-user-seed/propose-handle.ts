import { normalizeGoFastWithMeSlug } from '@/lib/gofast-with-me/gofast-with-me-url-service';
import { prisma } from '@/lib/prisma';

/** Prod shells staff seeded via App Management — no Firebase, no email (not name+email RSVPs). */
export const staffNewUserSeedListWhere = {
  firebaseId: null,
  email: null,
} as const;

function baseFromNames(firstName?: string | null, lastName?: string | null): string {
  const first = normalizeGoFastWithMeSlug(String(firstName ?? ''));
  const last = normalizeGoFastWithMeSlug(String(lastName ?? ''));
  const combined = first + last;
  if (combined.length >= 3) return combined.slice(0, 30);
  const single = first || last;
  if (single.length >= 3) return single.slice(0, 30);
  return '';
}

/** Allocate an unused gofastHandle; derives from names when slug omitted. */
export async function proposeAvailableGoFastHandle(opts: {
  gofastHandle?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  excludeAthleteId?: string;
}): Promise<string | null> {
  let base = normalizeGoFastWithMeSlug(String(opts.gofastHandle ?? ''));
  if (!base) {
    base = baseFromNames(opts.firstName, opts.lastName);
  }
  if (!base) return null;

  for (let i = 0; i < 50; i += 1) {
    const candidate = i === 0 ? base : `${base}${i}`;
    const taken = await prisma.athlete.findFirst({
      where: {
        gofastHandle: { equals: candidate, mode: 'insensitive' },
        ...(opts.excludeAthleteId ? { NOT: { id: opts.excludeAthleteId } } : {}),
      },
      select: { id: true },
    });
    if (!taken) return candidate;
  }
  return null;
}