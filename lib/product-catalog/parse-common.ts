import type { ProductShoeIntendedUse } from "@prisma/client";

export type CommonProductFields = {
  brandId: string;
  name: string;
  productType: string | null;
  description: string | null;
  features: string[];
  imageUrl: string | null;
  officialUrl: string | null;
};

function trimOpt(value: unknown): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  return s.length ? s : null;
}

export function parseFeaturesField(raw: unknown): string[] {
  if (raw == null || raw === "") return [];
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x).trim()).filter(Boolean);
  }
  const s = String(raw).trim();
  if (!s) return [];
  return s
    .split(/[|]/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export function parseCommonProductFields(
  body: Record<string, unknown>,
): { ok: true; data: CommonProductFields } | { ok: false; error: string } {
  const brandId = trimOpt(body.brandId);
  const name = trimOpt(body.name ?? body.productName);
  if (!brandId) return { ok: false, error: "brandId is required" };
  if (!name) return { ok: false, error: "name is required" };

  return {
    ok: true,
    data: {
      brandId,
      name,
      productType: trimOpt(body.productType),
      description: trimOpt(body.description),
      features: parseFeaturesField(body.features),
      imageUrl: trimOpt(body.imageUrl),
      officialUrl: trimOpt(body.officialUrl),
    },
  };
}

const INTENDED_USE_ALIASES: Record<string, ProductShoeIntendedUse> = {
  daily_trainer: "DAILY_TRAINER",
  dailytrainer: "DAILY_TRAINER",
  daily: "DAILY_TRAINER",
  trainer: "DAILY_TRAINER",
  recovery: "RECOVERY",
  long_run: "LONG_RUN",
  longrun: "LONG_RUN",
  tempo: "TEMPO",
  racing: "RACING",
  race: "RACING",
};

const INTENDED_USE_SET = new Set<ProductShoeIntendedUse>([
  "DAILY_TRAINER",
  "RECOVERY",
  "LONG_RUN",
  "TEMPO",
  "RACING",
]);

export function parseIntendedUses(raw: unknown): ProductShoeIntendedUse[] {
  if (raw == null || raw === "") return [];
  const parts =
    typeof raw === "string"
      ? raw.split(/[|;]/)
      : Array.isArray(raw)
        ? raw.map(String)
        : [];
  const out: ProductShoeIntendedUse[] = [];
  for (const part of parts) {
    const token = part.trim().toLowerCase().replace(/\s+/g, "_");
    if (!token) continue;
    const mapped =
      INTENDED_USE_ALIASES[token] ?? (token.toUpperCase() as ProductShoeIntendedUse);
    if (INTENDED_USE_SET.has(mapped) && !out.includes(mapped)) out.push(mapped);
  }
  return out;
}

export function parseOptionalBoolean(raw: unknown): boolean | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  const v = String(raw).trim().toLowerCase();
  if (v === "true" || v === "1" || v === "yes") return true;
  if (v === "false" || v === "0" || v === "no") return false;
  return null;
}

export function parseOptionalFloat(raw: unknown): number | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  const n = Number(String(raw).trim());
  return Number.isFinite(n) ? n : null;
}

export function parseOptionalInt(raw: unknown): number | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  const n = Number.parseInt(String(raw).trim(), 10);
  return Number.isFinite(n) ? n : null;
}

export function parseOptionalDate(raw: unknown): Date | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  const d = new Date(String(raw).trim());
  return Number.isNaN(d.getTime()) ? null : d;
}