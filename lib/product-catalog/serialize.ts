import type { ProductDomain } from "@/lib/product-catalog/domains";

export type ProductRowWithBrand = {
  id: string;
  brandId: string;
  name: string;
  productType: string | null;
  imageUrl: string | null;
  description?: string | null;
  features?: string[];
  officialUrl?: string | null;
  brand?: { id: string; name: string; logoUrl: string | null } | null;
};

export function serializeProductRow(domain: ProductDomain, row: Record<string, unknown>) {
  const brand = row.brand as ProductRowWithBrand["brand"];
  const { brand: _brand, ...rest } = row;
  void _brand;
  return {
    domain,
    brandName: brand?.name ?? null,
    brandLogoUrl: brand?.logoUrl ?? null,
    ...rest,
    features: Array.isArray(rest.features) ? rest.features : [],
  };
}

export const brandInclude = {
  brand: { select: { id: true, name: true, logoUrl: true } },
} as const;

export function searchResultShape(domain: ProductDomain, row: ProductRowWithBrand) {
  return {
    domain,
    id: row.id,
    name: row.name,
    productType: row.productType,
    imageUrl: row.imageUrl,
    brandId: row.brandId,
    brandName: row.brand?.name ?? null,
    brandLogoUrl: row.brand?.logoUrl ?? null,
  };
}