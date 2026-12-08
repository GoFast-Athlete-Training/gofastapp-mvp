import { coachPlatformBaseUrl } from '@/lib/product-host';

export function coachPlatformUrl(path = '/dashboard'): string {
  const base = coachPlatformBaseUrl();
  const p = path.startsWith('/') ? path : `/${path}`;
  return `${base}${p}`;
}