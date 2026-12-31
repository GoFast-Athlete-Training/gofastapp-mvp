import type { ProductDomain } from "@/lib/product-catalog/domains";
import { PRODUCT_DOMAINS, parseProductDomainSlug } from "@/lib/product-catalog/domains";
import { productDelegateDefault } from "@/lib/product-catalog/prisma-delegate";
import { brandInclude, searchResultShape } from "@/lib/product-catalog/serialize";

export function parseSearchDomainParam(raw: string | null): ProductDomain | null {
  return parseProductDomainSlug(raw);
}

export async function searchProductsInDomain(
  domain: ProductDomain,
  q: string,
  limit: number,
) {
  const delegate = productDelegateDefault(domain);
  const take = Math.min(Math.max(limit, 1), 50);
  const rows = (await delegate.findMany({
    where: {
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { productType: { contains: q, mode: "insensitive" } },
      ],
    },
    take,
    orderBy: [{ name: "asc" }],
    include: brandInclude,
  })) as Array<{
    id: string;
    brandId: string;
    name: string;
    productType: string | null;
    imageUrl: string | null;
    brand?: { id: string; name: string; logoUrl: string | null } | null;
  }>;

  return rows.map((row) => searchResultShape(domain, row));
}

export { PRODUCT_DOMAINS };