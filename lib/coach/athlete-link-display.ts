export function athleteDisplayName(athlete: {
  firstName: string | null;
  lastName: string | null;
  gofastHandle: string | null;
}): string {
  const first = athlete.firstName?.trim() || "";
  const last = athlete.lastName?.trim() || "";
  const full = [first, last].filter(Boolean).join(" ").trim();
  if (full) return full;
  const handle = athlete.gofastHandle?.trim();
  if (handle) return `@${handle}`;
  return "GoFast athlete";
}