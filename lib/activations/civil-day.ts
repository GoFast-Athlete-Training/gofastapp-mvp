const CIVIL_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function parseCivilDay(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw !== "string") return null;
  const v = raw.trim().slice(0, 10);
  if (!v) return null;
  return CIVIL_DAY.test(v) ? v : null;
}

export function dayFromIsoOrCivil(raw: unknown): string | null {
  if (raw == null) return null;
  if (typeof raw !== "string") return null;
  const v = raw.trim();
  if (!v) return null;
  if (CIVIL_DAY.test(v.slice(0, 10))) return v.slice(0, 10);
  return null;
}
