export type LinkedClubSnap = {
  clubId: string;
  clubName: string;
  clubSlug: string | null;
};

export function parseLinkedClubs(value: unknown): LinkedClubSnap[] {
  if (!Array.isArray(value)) return [];
  const out: LinkedClubSnap[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    if (typeof row.clubId !== "string" || !row.clubId.trim()) continue;
    if (typeof row.clubName !== "string" || !row.clubName.trim()) continue;
    out.push({
      clubId: row.clubId.trim(),
      clubName: row.clubName.trim(),
      clubSlug: typeof row.clubSlug === "string" && row.clubSlug.trim() ? row.clubSlug.trim() : null,
    });
  }
  return out;
}
