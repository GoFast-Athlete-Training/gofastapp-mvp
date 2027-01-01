import { getContentPublicBaseUrl } from "@/lib/public-race-url";
import type { GofastLogoOwnerKind } from "@prisma/client";

function contentSegmentForOwnerKind(kind: GofastLogoOwnerKind): string {
  switch (kind) {
    case "race":
      return "races";
    case "club":
      return "clubs";
    case "brand":
      return "sponsors";
    case "charity":
      return "charities";
    default:
      return "sponsors";
  }
}

export function ownerLogoContentUrl(
  ownerKind: GofastLogoOwnerKind,
  slug: string,
): string {
  const segment = contentSegmentForOwnerKind(ownerKind);
  const origin = getContentPublicBaseUrl().replace(/\/$/, "");
  return `${origin}/content/${segment}/${encodeURIComponent(slug)}/logo.png`;
}

export function isOwnerLogoLookupUrl(
  ownerKind: GofastLogoOwnerKind,
  url: string | null | undefined,
): boolean {
  const segment = contentSegmentForOwnerKind(ownerKind);
  const u = url?.trim() || "";
  return new RegExp(`/content/${segment}/[^/]+/logo\\.png`, "i").test(u);
}