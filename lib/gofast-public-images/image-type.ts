import type { GofastPublicImageType } from "@prisma/client";

const VALUES: GofastPublicImageType[] = ["action", "group", "illustration"];

export function parseGofastPublicImageType(raw: unknown): GofastPublicImageType | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim() as GofastPublicImageType;
  return VALUES.includes(v) ? v : null;
}