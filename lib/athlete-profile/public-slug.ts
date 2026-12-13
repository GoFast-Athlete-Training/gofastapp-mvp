import { normalizeGoFastWithMeSlug } from '@/lib/gofast-with-me/gofast-with-me-url-service';
import { runnerPublicLandingUrl } from '@/lib/gofast-with-me/runner-public-url';

export type AthleteSlugFields = {
  gofastHandle: string | null;
  publicSlug?: string | null;
};

export function athletePublicSlugSegment(athlete: AthleteSlugFields): string | null {
  const vanity = athlete.publicSlug?.trim();
  if (vanity) return normalizeGoFastWithMeSlug(vanity);
  const handle = athlete.gofastHandle?.trim();
  if (!handle) return null;
  return normalizeGoFastWithMeSlug(handle);
}

export function athletePublicProfileUrl(athlete: AthleteSlugFields): string | null {
  const segment = athletePublicSlugSegment(athlete);
  if (!segment) return null;
  return runnerPublicLandingUrl(segment);
}