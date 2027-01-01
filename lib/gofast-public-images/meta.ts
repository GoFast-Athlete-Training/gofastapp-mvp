import { prisma } from "@/lib/prisma";

const TAG_MAX = 12;
const TAG_LEN = 40;
const CREDIT_LEN = 240;
const TITLE_LEN = 120;

export function normalizePhotoCredit(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().replace(/\s+/g, " ").slice(0, CREDIT_LEN);
}

export function parseImageTags(value: unknown): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(",")
      : [];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const tag = item.trim().toLowerCase().replace(/\s+/g, " ").slice(0, TAG_LEN);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag);
    if (tags.length >= TAG_MAX) break;
  }
  return tags;
}

export function normalizeImageTitle(value: unknown): string {
  if (typeof value !== "string") return "";
  const t = value.trim().replace(/\s+/g, " ");
  return t.slice(0, TITLE_LEN);
}

export function slugifyImageTitle(title: string): string {
  const base =
    title
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "image";
  return base;
}

export async function uniquePublicImageSlug(title: string): Promise<string> {
  const base = slugifyImageTitle(title);
  let slug = base;
  for (let n = 2; n < 50; n += 1) {
    const taken = await prisma.gofast_public_images.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (!taken) return slug;
    slug = `${base}-${n}`;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/** Rows auto-registered from unauthenticated /api/upload are hidden from staff search. */
export function isStaffLibraryRow(row: {
  uploadedByStaffId: string | null;
  kind: string | null;
}): boolean {
  if (row.uploadedByStaffId?.trim()) return true;
  if (row.kind === "public_header") return false;
  if (row.kind === "race_header" || row.kind === "product") return true;
  return false;
}