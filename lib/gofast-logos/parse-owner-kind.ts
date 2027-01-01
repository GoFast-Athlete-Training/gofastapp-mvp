import type { GofastLogoOwnerKind } from "@prisma/client";

const VALUES: GofastLogoOwnerKind[] = ["race", "club", "brand", "charity"];

export function parseGofastLogoOwnerKind(raw: unknown): GofastLogoOwnerKind | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase() as GofastLogoOwnerKind;
  return VALUES.includes(v) ? v : null;
}