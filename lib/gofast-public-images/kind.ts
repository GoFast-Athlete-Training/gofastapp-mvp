import type { GofastPublicImageKind } from "@prisma/client";

const KINDS: GofastPublicImageKind[] = ["race_header", "public_header", "product"];

export function parseGofastPublicImageKind(raw: unknown): GofastPublicImageKind | null {
  if (typeof raw !== "string") return null;
  const k = raw.trim() as GofastPublicImageKind;
  return KINDS.includes(k) ? k : null;
}