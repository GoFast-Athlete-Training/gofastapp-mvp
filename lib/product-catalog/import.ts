import type { ProductDomain } from "@/lib/product-catalog/domains";
import { assertProdBrandExists } from "@/lib/product-catalog/brand";
import {
  csvRecordToProductBody,
  extractProductImportCsv,
  parseProductCsv,
} from "@/lib/product-catalog/csv";
import {
  buildDomainCreateData,
  buildDomainPatchData,
} from "@/lib/product-catalog/parse-domain-data";
import { productDelegateDefault } from "@/lib/product-catalog/prisma-delegate";
import { brandInclude } from "@/lib/product-catalog/serialize";

export type ProductImportError = { index: number; error: string };

export type ProductImportResult = {
  created: number;
  updated: number;
  errors: ProductImportError[];
};

export function parseProductImportRecords(
  domain: ProductDomain,
  csv: string,
): { records: Record<string, string>[]; errors: string[] } {
  const errors: string[] = [];
  const normalized = extractProductImportCsv(csv, domain);
  const records = parseProductCsv(normalized);
  if (records.length === 0) {
    errors.push("No data rows found in CSV");
  }
  return { records, errors };
}

export async function validateProductRecords(
  domain: ProductDomain,
  records: Record<string, string>[],
): Promise<ProductImportResult> {
  const errors: ProductImportError[] = [];
  let wouldCreate = 0;
  let wouldUpdate = 0;
  const delegate = productDelegateDefault(domain);

  for (let index = 0; index < records.length; index++) {
    const record = records[index]!;
    const id = record.id?.trim();
    const body = csvRecordToProductBody(record);

    if (id) {
      const existing = await delegate.findUnique({ where: { id }, select: { id: true } });
      if (existing) {
        const parsed = buildDomainPatchData(domain, body);
        if (!parsed.ok) {
          errors.push({ index, error: parsed.error });
          continue;
        }
        wouldUpdate++;
      } else {
        const parsed = buildDomainCreateData(domain, body);
        if (!parsed.ok) {
          errors.push({ index, error: parsed.error });
          continue;
        }
        const brand = await assertProdBrandExists(parsed.data.brandId as string);
        if (!brand.ok) errors.push({ index, error: brand.error });
        else wouldCreate++;
      }
    } else {
      const parsed = buildDomainCreateData(domain, body);
      if (!parsed.ok) {
        errors.push({ index, error: parsed.error });
        continue;
      }
      const brand = await assertProdBrandExists(parsed.data.brandId as string);
      if (!brand.ok) errors.push({ index, error: brand.error });
      else wouldCreate++;
    }
  }

  return {
    created: wouldCreate,
    updated: wouldUpdate,
    errors,
  };
}

export async function importProductRecords(
  domain: ProductDomain,
  records: Record<string, string>[],
): Promise<ProductImportResult> {
  const errors: ProductImportError[] = [];
  let created = 0;
  let updated = 0;
  const delegate = productDelegateDefault(domain);

  for (let index = 0; index < records.length; index++) {
    const record = records[index]!;
    const id = record.id?.trim();
    const body = csvRecordToProductBody(record);

    try {
      if (id) {
        const existing = await delegate.findUnique({ where: { id }, select: { id: true } });
        if (existing) {
          const parsed = buildDomainPatchData(domain, body);
          if (!parsed.ok) {
            errors.push({ index, error: parsed.error });
            continue;
          }
          if (parsed.data.brandId) {
            const brand = await assertProdBrandExists(parsed.data.brandId as string);
            if (!brand.ok) {
              errors.push({ index, error: brand.error });
              continue;
            }
          }
          await delegate.update({
            where: { id },
            data: parsed.data,
            include: brandInclude,
          });
          updated++;
          continue;
        }
      }

      const parsed = buildDomainCreateData(domain, body);
      if (!parsed.ok) {
        errors.push({ index, error: parsed.error });
        continue;
      }
      const brand = await assertProdBrandExists(parsed.data.brandId as string);
      if (!brand.ok) {
        errors.push({ index, error: brand.error });
        continue;
      }

      if (id) {
        await delegate.create({
          data: { id, ...parsed.data },
          include: brandInclude,
        });
      } else {
        await delegate.create({
          data: parsed.data,
          include: brandInclude,
        });
      }
      created++;
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Import failed";
      errors.push({ index, error: msg });
    }
  }

  return { created, updated, errors };
}