import { athleteHasCoachDesignation } from '@/lib/coach-athlete-designation';
import { requireAthleteFromBearer } from '@/lib/training/require-athlete';

export async function requireCoachAthleteFromBearer(request: Request) {
  const auth = await requireAthleteFromBearer(request);
  if ('error' in auth) return auth;
  const designated = await athleteHasCoachDesignation(auth.athlete.id);
  if (!designated) {
    return { error: 'Coach access required', status: 403 as const };
  }
  return auth;
}
