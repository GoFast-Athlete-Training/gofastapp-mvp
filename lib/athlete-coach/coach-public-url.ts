import { normalizeGoFastWithMeSlug } from '@/lib/gofast-with-me/gofast-with-me-url-service';
import { getGoFastAppPublicUrl } from '@/lib/gofast-app-public-url';

/** Share-link base for coaching (coaches.* door or prod athlete host). */
export function getCoachPublicBaseUrl(): string {
  const coaches =
    process.env.NEXT_PUBLIC_COACHES_PUBLIC_URL?.replace(/\/$/, '') ||
    process.env.NEXT_PUBLIC_GOFAST_APP_URL?.replace(/\/$/, '');
  if (coaches) return coaches;
  return getGoFastAppPublicUrl();
}

/** In-app and coaches-host relative path (coach handle). */
export function coachStorefrontPath(handle: string): string {
  const slug = normalizeGoFastWithMeSlug(handle);
  if (!slug) return '/find-coaches';
  return `/coaching/${encodeURIComponent(slug)}`;
}

export function coachPublicLandingUrl(handle: string, baseUrl?: string): string {
  const slug = normalizeGoFastWithMeSlug(handle);
  const base = (baseUrl ?? getCoachPublicBaseUrl()).replace(/\/$/, '');
  return `${base}${coachStorefrontPath(slug)}`;
}
