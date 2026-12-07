export function slugifyActivationName(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || "activation";
}

export async function uniqueActivationSlug(
  base: string,
  isTaken: (slug: string) => Promise<boolean>,
): Promise<string> {
  const root = slugifyActivationName(base);
  if (!(await isTaken(root))) return root;
  for (let i = 2; i < 50; i += 1) {
    const next = `${root}-${i}`;
    if (!(await isTaken(next))) return next;
  }
  return `${root}-${Date.now().toString(36)}`;
}

export async function uniqueClubActivationSlug(
  base: string,
  isTaken: (slug: string) => Promise<boolean>,
): Promise<string> {
  return uniqueActivationSlug(base, isTaken);
}
