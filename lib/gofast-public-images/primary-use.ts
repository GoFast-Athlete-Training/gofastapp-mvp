import type { GofastPublicImagePrimaryUse } from "@prisma/client";

const VALUES: GofastPublicImagePrimaryUse[] = [
  "race",
  "club",
  "article",
  "activation",
  "product",
];

export function parseGofastPublicImagePrimaryUse(raw: unknown): GofastPublicImagePrimaryUse | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim() as GofastPublicImagePrimaryUse;
  return VALUES.includes(v) ? v : null;
}

/** Legacy `kind` → primaryUse for uploads that still send kind. */
export function primaryUseFromLegacyKind(
  kind: string | null | undefined,
): GofastPublicImagePrimaryUse | null {
  if (!kind) return null;
  switch (kind.trim()) {
    case "race_header":
      return "race";
    case "product":
      return "product";
    default:
      return null;
  }
}