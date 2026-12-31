/** Six independent product domains — no parent products table. */
export const PRODUCT_DOMAINS = [
  "shoes",
  "apparel",
  "nutrition",
  "electronics",
  "accessories",
  "recovery",
] as const;

export type ProductDomain = (typeof PRODUCT_DOMAINS)[number];

export const PRODUCT_DOMAIN_API_SLUG: Record<ProductDomain, string> = {
  shoes: "product-shoes",
  apparel: "product-apparel",
  nutrition: "product-nutrition",
  electronics: "product-electronics",
  accessories: "product-accessories",
  recovery: "product-recovery",
};

const SLUG_TO_DOMAIN = Object.fromEntries(
  Object.entries(PRODUCT_DOMAIN_API_SLUG).map(([d, s]) => [s, d]),
) as Record<string, ProductDomain>;

export function parseProductDomainSlug(slug: string | null | undefined): ProductDomain | null {
  if (!slug?.trim()) return null;
  const key = slug.trim().toLowerCase();
  if ((PRODUCT_DOMAINS as readonly string[]).includes(key)) return key as ProductDomain;
  return SLUG_TO_DOMAIN[key] ?? null;
}

/** Shared CSV / API columns on every domain */
export const COMMON_CSV_HEADERS = [
  "id",
  "brandId",
  "name",
  "productType",
  "description",
  "features",
  "imageUrl",
  "officialUrl",
] as const;

export const DOMAIN_EXTRA_CSV_HEADERS: Record<ProductDomain, readonly string[]> = {
  shoes: [
    "seriesName",
    "modelVersion",
    "benefits",
    "notableAchievements",
    "sourceUrl",
    "intendedUses",
    "surface",
    "carbonPlated",
    "plateMaterial",
    "cushioningType",
    "supportType",
    "proprietaryTech",
    "weightGrams",
    "weightReferenceSize",
    "heelStackMm",
    "forefootStackMm",
    "dropMm",
    "msrp",
    "currency",
    "releaseDate",
  ],
  apparel: ["material"],
  nutrition: [
    "servingSize",
    "servingUnit",
    "servingDescription",
    "caloriesKcal",
    "carbohydratesGrams",
    "sugarsGrams",
    "proteinGrams",
    "fatGrams",
    "caffeineMg",
    "sodiumMg",
    "potassiumMg",
    "magnesiumMg",
    "suggestedUse",
    "preparationInstructions",
    "recommendedWaterMl",
  ],
  electronics: [],
  accessories: [],
  recovery: [],
};

export function csvHeadersForDomain(domain: ProductDomain): string[] {
  return [...COMMON_CSV_HEADERS, ...DOMAIN_EXTRA_CSV_HEADERS[domain]];
}