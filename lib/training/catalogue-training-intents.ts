/** Catalogue `trainingIntent` — single optional string (why). */

export function trimTrainingIntentString(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const t = raw.trim();
  return t.length > 0 ? t : null;
}

/** Normalize API/CSV body: string, legacy array, or JSON array string → one string. */
export function normalizeTrainingIntentString(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "string") {
    const t = raw.trim();
    if (!t) return null;
    if (t.startsWith("[")) {
      try {
        return normalizeTrainingIntentString(JSON.parse(t) as unknown);
      } catch {
        return t;
      }
    }
    const lines = t
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length > 1) {
      return lines.join(". ");
    }
    if (t.includes("|")) {
      return t
        .split("|")
        .map((s) => s.trim())
        .filter(Boolean)
        .join(". ");
    }
    return t;
  }
  if (Array.isArray(raw)) {
    const parts = raw
      .filter((v): v is string => typeof v === "string")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return null;
    const uniq = [...new Set(parts)];
    return uniq.join(". ");
  }
  return null;
}

/** Undefined = omit field on patch; null = clear; string = set. */
export function parseTrainingIntentField(
  body: Record<string, unknown>
): string | null | undefined {
  if (!Object.prototype.hasOwnProperty.call(body, "trainingIntent")) return undefined;
  return normalizeTrainingIntentString(body.trainingIntent);
}

export function parseTrainingIntentFromCell(raw: string): string | null {
  return normalizeTrainingIntentString(raw);
}

/** @deprecated Use normalizeTrainingIntentString */
export function normalizeTrainingIntentArray(values: string[]): string[] {
  return values.map((s) => s.trim()).filter(Boolean);
}