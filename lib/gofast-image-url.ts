import {
  parseGofastImageSize,
  type GofastImageSizeName,
} from "@/lib/gofast-public-images/image-sizes";
import { isPublicImageLookupUrl } from "@/lib/gofast-public-images/public-url";

/** Append ?size= to library URLs; pass through any other URL unchanged. */
export function gofastImageUrl(
  url: string | null | undefined,
  size?: GofastImageSizeName | string | null,
): string {
  const raw = url?.trim() || "";
  if (!raw) return "";
  const parsedSize = parseGofastImageSize(size);
  if (!parsedSize || !isPublicImageLookupUrl(raw)) return raw;
  try {
    const u = new URL(raw);
    u.searchParams.set("size", parsedSize);
    return u.toString();
  } catch {
    const join = raw.includes("?") ? "&" : "?";
    return `${raw}${join}size=${parsedSize}`;
  }
}