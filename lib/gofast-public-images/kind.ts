import type { GofastPublicImageKind, GofastPublicImagePrimaryUse } from "@prisma/client";

const KINDS: GofastPublicImageKind[] = ["race_header", "public_header", "product"];

export function parseGofastPublicImageKind(raw: unknown): GofastPublicImageKind | null {
  if (typeof raw !== "string") return null;
  const k = raw.trim() as GofastPublicImageKind;
  return KINDS.includes(k) ? k : null;
}

export function legacyKindFromPrimaryUse(
  primaryUse: GofastPublicImagePrimaryUse | null,
): GofastPublicImageKind | null {
  if (!primaryUse) return null;
  switch (primaryUse) {
    case "race":
      return "race_header";
    case "product":
      return "product";
    default:
      return null;
  }
}