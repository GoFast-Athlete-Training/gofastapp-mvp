import { getContentPublicBaseUrl } from "@/lib/public-race-url";

export function publicImageContentUrl(slug: string): string {
  const origin = getContentPublicBaseUrl().replace(/\/$/, "");
  return `${origin}/content/images/${encodeURIComponent(slug)}`;
}

export function isPublicImageLookupUrl(url: string | null | undefined): boolean {
  const u = url?.trim() || "";
  return /\/content\/images\/[^/?#]+/i.test(u);
}

export function slugFromPublicImageLookupUrl(url: string | null | undefined): string | null {
  const u = url?.trim() || "";
  const m = u.match(/\/content\/images\/([^/?#]+)/i);
  if (!m?.[1]) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}