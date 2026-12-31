import type { PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { ProductDomain } from "@/lib/product-catalog/domains";

type ProductDelegate = {
  findMany: (args: object) => Promise<unknown[]>;
  findUnique: (args: object) => Promise<unknown>;
  create: (args: object) => Promise<unknown>;
  update: (args: object) => Promise<unknown>;
  delete: (args: object) => Promise<unknown>;
  upsert: (args: object) => Promise<unknown>;
};

export function productDelegate(
  client: PrismaClient,
  domain: ProductDomain,
): ProductDelegate {
  switch (domain) {
    case "shoes":
      return client.product_shoes as unknown as ProductDelegate;
    case "apparel":
      return client.product_apparel as unknown as ProductDelegate;
    case "nutrition":
      return client.product_nutrition as unknown as ProductDelegate;
    case "electronics":
      return client.product_electronics as unknown as ProductDelegate;
    case "accessories":
      return client.product_accessories as unknown as ProductDelegate;
    case "recovery":
      return client.product_recovery as unknown as ProductDelegate;
    default:
      throw new Error(`Unknown product domain: ${domain}`);
  }
}

export function productDelegateDefault(domain: ProductDomain) {
  return productDelegate(prisma, domain);
}