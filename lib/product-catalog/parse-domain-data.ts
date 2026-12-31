import { Prisma } from "@prisma/client";
import type { ProductDomain } from "@/lib/product-catalog/domains";
import {
  parseCommonProductFields,
  parseFeaturesField,
  parseIntendedUses,
  parseOptionalBoolean,
  parseOptionalDate,
  parseOptionalFloat,
  parseOptionalInt,
} from "@/lib/product-catalog/parse-common";

function optStr(value: unknown): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  return s.length ? s : null;
}

function parseMsrp(raw: unknown): Prisma.Decimal | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  const n = Number(String(raw).trim());
  if (!Number.isFinite(n)) return null;
  return new Prisma.Decimal(n);
}

function shoeExtras(body: Record<string, unknown>): Record<string, unknown> {
  return {
    seriesName: optStr(body.seriesName),
    modelVersion: optStr(body.modelVersion),
    benefits: optStr(body.benefits),
    notableAchievements: optStr(body.notableAchievements),
    sourceUrl: optStr(body.sourceUrl),
    intendedUses: parseIntendedUses(body.intendedUses),
    surface: optStr(body.surface),
    carbonPlated: parseOptionalBoolean(body.carbonPlated),
    plateMaterial: optStr(body.plateMaterial),
    cushioningType: optStr(body.cushioningType),
    supportType: optStr(body.supportType),
    proprietaryTech: optStr(body.proprietaryTech),
    weightGrams: parseOptionalInt(body.weightGrams),
    weightReferenceSize: optStr(body.weightReferenceSize),
    heelStackMm: parseOptionalFloat(body.heelStackMm),
    forefootStackMm: parseOptionalFloat(body.forefootStackMm),
    dropMm: parseOptionalFloat(body.dropMm),
    msrp: parseMsrp(body.msrp),
    currency: optStr(body.currency) ?? "usd",
    releaseDate: parseOptionalDate(body.releaseDate),
  };
}

function nutritionExtras(body: Record<string, unknown>): Record<string, unknown> {
  return {
    servingSize: parseOptionalFloat(body.servingSize),
    servingUnit: optStr(body.servingUnit),
    servingDescription: optStr(body.servingDescription),
    caloriesKcal: parseOptionalFloat(body.caloriesKcal),
    carbohydratesGrams: parseOptionalFloat(body.carbohydratesGrams),
    sugarsGrams: parseOptionalFloat(body.sugarsGrams),
    proteinGrams: parseOptionalFloat(body.proteinGrams),
    fatGrams: parseOptionalFloat(body.fatGrams),
    caffeineMg: parseOptionalFloat(body.caffeineMg),
    sodiumMg: parseOptionalFloat(body.sodiumMg),
    potassiumMg: parseOptionalFloat(body.potassiumMg),
    magnesiumMg: parseOptionalFloat(body.magnesiumMg),
    suggestedUse: optStr(body.suggestedUse),
    preparationInstructions: optStr(body.preparationInstructions),
    recommendedWaterMl: parseOptionalFloat(body.recommendedWaterMl),
  };
}

export function buildDomainCreateData(
  domain: ProductDomain,
  body: Record<string, unknown>,
): { ok: true; data: Record<string, unknown> } | { ok: false; error: string } {
  const common = parseCommonProductFields(body);
  if (!common.ok) return common;

  switch (domain) {
    case "shoes":
      return { ok: true, data: { ...common.data, ...shoeExtras(body) } };
    case "apparel":
      return { ok: true, data: { ...common.data, material: optStr(body.material) } };
    case "nutrition":
      return { ok: true, data: { ...common.data, ...nutritionExtras(body) } };
    case "electronics":
    case "accessories":
    case "recovery":
      return { ok: true, data: { ...common.data } };
    default:
      return { ok: false, error: "Unknown domain" };
  }
}

export function buildDomainPatchData(
  domain: ProductDomain,
  body: Record<string, unknown>,
): { ok: true; data: Record<string, unknown> } | { ok: false; error: string } {
  const data: Record<string, unknown> = {};

  if (body.brandId !== undefined) {
    const brandId = optStr(body.brandId);
    if (!brandId) return { ok: false, error: "brandId cannot be empty" };
    data.brandId = brandId;
  }
  if (body.name !== undefined || body.productName !== undefined) {
    const name = optStr(body.name ?? body.productName);
    if (!name) return { ok: false, error: "name cannot be empty" };
    data.name = name;
  }
  if (body.productType !== undefined) data.productType = optStr(body.productType);
  if (body.description !== undefined) data.description = optStr(body.description);
  if (body.features !== undefined) data.features = parseFeaturesField(body.features);
  if (body.imageUrl !== undefined) data.imageUrl = optStr(body.imageUrl);
  if (body.officialUrl !== undefined) data.officialUrl = optStr(body.officialUrl);

  const patchDomainExtras = (extras: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(extras)) {
      if (body[key] !== undefined) data[key] = value;
    }
  };

  switch (domain) {
    case "shoes":
      patchDomainExtras(shoeExtras(body));
      break;
    case "apparel":
      if (body.material !== undefined) data.material = optStr(body.material);
      break;
    case "nutrition":
      patchDomainExtras(nutritionExtras(body));
      break;
    default:
      break;
  }

  if (Object.keys(data).length === 0) {
    return { ok: false, error: "No fields to update" };
  }
  return { ok: true, data };
}