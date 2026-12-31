import { NextRequest, NextResponse } from "next/server";
import type { ProductDomain } from "@/lib/product-catalog/domains";
import { assertProdBrandExists } from "@/lib/product-catalog/brand";
import { productCsvTemplate, productRowsToCsv } from "@/lib/product-catalog/csv";
import {
  importProductRecords,
  parseProductImportRecords,
  validateProductRecords,
} from "@/lib/product-catalog/import";
import {
  buildDomainCreateData,
  buildDomainPatchData,
} from "@/lib/product-catalog/parse-domain-data";
import { productDelegateDefault } from "@/lib/product-catalog/prisma-delegate";
import { brandInclude, serializeProductRow } from "@/lib/product-catalog/serialize";
import {
  assertStaffBearerAuth,
  getForwardedStaffId,
} from "@/lib/training/training-engine-auth";

async function requireStaff(request: NextRequest): Promise<NextResponse | null> {
  const authErr = await assertStaffBearerAuth(request);
  if (authErr) return authErr;
  const staffId = getForwardedStaffId(request);
  if (!staffId) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  void staffId;
  return null;
}

export function createStaffProductHandlers(domain: ProductDomain) {
  const list = async (request: NextRequest) => {
    const auth = await requireStaff(request);
    if (auth) return auth;
    try {
      const q = request.nextUrl.searchParams.get("q")?.trim();
      const brandId = request.nextUrl.searchParams.get("brandId")?.trim();
      const take = Math.min(
        Number.parseInt(request.nextUrl.searchParams.get("limit") ?? "50", 10) || 50,
        200,
      );
      const delegate = productDelegateDefault(domain);
      const where: Record<string, unknown> = {};
      if (brandId) where.brandId = brandId;
      if (q) {
        where.OR = [
          { name: { contains: q, mode: "insensitive" } },
          { productType: { contains: q, mode: "insensitive" } },
        ];
      }
      const rows = (await delegate.findMany({
        where,
        take,
        orderBy: [{ name: "asc" }],
        include: brandInclude,
      })) as Record<string, unknown>[];
      return NextResponse.json({
        success: true,
        domain,
        products: rows.map((r) => serializeProductRow(domain, r)),
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Server error";
      console.error(`GET staff ${domain}`, e);
      return NextResponse.json({ success: false, error: msg }, { status: 500 });
    }
  };

  const create = async (request: NextRequest) => {
    const auth = await requireStaff(request);
    if (auth) return auth;
    try {
      const body = (await request.json()) as Record<string, unknown>;
      const parsed = buildDomainCreateData(domain, body);
      if (!parsed.ok) {
        return NextResponse.json({ success: false, error: parsed.error }, { status: 400 });
      }
      const brand = await assertProdBrandExists(parsed.data.brandId as string);
      if (!brand.ok) {
        return NextResponse.json({ success: false, error: brand.error }, { status: 400 });
      }
      const id = typeof body.id === "string" && body.id.trim() ? body.id.trim() : undefined;
      const delegate = productDelegateDefault(domain);
      const row = (await delegate.create({
        data: id ? { id, ...parsed.data } : parsed.data,
        include: brandInclude,
      })) as Record<string, unknown>;
      return NextResponse.json({
        success: true,
        product: serializeProductRow(domain, row),
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Server error";
      console.error(`POST staff ${domain}`, e);
      return NextResponse.json({ success: false, error: msg }, { status: 500 });
    }
  };

  const getById = async (_request: NextRequest, id: string) => {
    const auth = await requireStaff(_request);
    if (auth) return auth;
    try {
      const delegate = productDelegateDefault(domain);
      const row = (await delegate.findUnique({
        where: { id },
        include: brandInclude,
      })) as Record<string, unknown> | null;
      if (!row) {
        return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
      }
      return NextResponse.json({
        success: true,
        product: serializeProductRow(domain, row),
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Server error";
      return NextResponse.json({ success: false, error: msg }, { status: 500 });
    }
  };

  const patchById = async (request: NextRequest, id: string) => {
    const auth = await requireStaff(request);
    if (auth) return auth;
    try {
      const body = (await request.json()) as Record<string, unknown>;
      const parsed = buildDomainPatchData(domain, body);
      if (!parsed.ok) {
        return NextResponse.json({ success: false, error: parsed.error }, { status: 400 });
      }
      if (parsed.data.brandId) {
        const brand = await assertProdBrandExists(parsed.data.brandId as string);
        if (!brand.ok) {
          return NextResponse.json({ success: false, error: brand.error }, { status: 400 });
        }
      }
      const delegate = productDelegateDefault(domain);
      const row = (await delegate.update({
        where: { id },
        data: parsed.data,
        include: brandInclude,
      })) as Record<string, unknown>;
      return NextResponse.json({
        success: true,
        product: serializeProductRow(domain, row),
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Server error";
      if (msg.includes("Record to update not found")) {
        return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
      }
      return NextResponse.json({ success: false, error: msg }, { status: 500 });
    }
  };

  const deleteById = async (_request: NextRequest, id: string) => {
    const auth = await requireStaff(_request);
    if (auth) return auth;
    try {
      const delegate = productDelegateDefault(domain);
      await delegate.delete({ where: { id } });
      return NextResponse.json({ success: true });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Server error";
      if (msg.includes("Record to delete does not exist")) {
        return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
      }
      return NextResponse.json({ success: false, error: msg }, { status: 500 });
    }
  };

  const exportCsv = async (request: NextRequest) => {
    const auth = await requireStaff(request);
    if (auth) return auth;
    try {
      const brandId = request.nextUrl.searchParams.get("brandId")?.trim();
      const delegate = productDelegateDefault(domain);
      const where = brandId ? { brandId } : {};
      const rows = (await delegate.findMany({
        where,
        orderBy: [{ name: "asc" }],
      })) as Record<string, unknown>[];
      const csv = productRowsToCsv(domain, rows);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${domain}-products.csv"`,
        },
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Server error";
      return NextResponse.json({ success: false, error: msg }, { status: 500 });
    }
  };

  const validateImport = async (request: NextRequest) => {
    const auth = await requireStaff(request);
    if (auth) return auth;
    try {
      const body = (await request.json()) as { csv?: string; rows?: Record<string, string>[] };
      let records = body.rows?.length ? body.rows : [];
      const parseErrors: string[] = [];
      if (records.length === 0 && typeof body.csv === "string") {
        const parsed = parseProductImportRecords(domain, body.csv);
        records = parsed.records;
        parseErrors.push(...parsed.errors);
      }
      if (records.length === 0) {
        return NextResponse.json(
          {
            success: false,
            error: parseErrors[0] ?? "csv or rows required",
          },
          { status: 400 },
        );
      }
      const result = await validateProductRecords(domain, records);
      const allErrors = [
        ...parseErrors.map((error, index) => ({ index, error })),
        ...result.errors,
      ];
      return NextResponse.json({
        success: allErrors.length === 0,
        domain,
        wouldCreate: result.created,
        wouldUpdate: result.updated,
        errors: allErrors.length ? allErrors : undefined,
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Server error";
      return NextResponse.json({ success: false, error: msg }, { status: 500 });
    }
  };

  const runImport = async (request: NextRequest) => {
    const auth = await requireStaff(request);
    if (auth) return auth;
    try {
      const body = (await request.json()) as { csv?: string; rows?: Record<string, string>[] };
      let records = body.rows?.length ? body.rows : [];
      const parseErrors: string[] = [];
      if (records.length === 0 && typeof body.csv === "string") {
        const parsed = parseProductImportRecords(domain, body.csv);
        records = parsed.records;
        parseErrors.push(...parsed.errors);
      }
      if (records.length === 0) {
        return NextResponse.json(
          {
            success: false,
            error: parseErrors[0] ?? "csv or rows required",
          },
          { status: 400 },
        );
      }
      const result = await importProductRecords(domain, records);
      const allErrors = [
        ...parseErrors.map((error, index) => ({ index, error })),
        ...result.errors,
      ];
      if (allErrors.length > 0 && result.created === 0 && result.updated === 0) {
        return NextResponse.json(
          { success: false, created: 0, updated: 0, errors: allErrors },
          { status: 400 },
        );
      }
      return NextResponse.json({
        success: allErrors.length === 0,
        created: result.created,
        updated: result.updated,
        errors: allErrors.length ? allErrors : undefined,
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Server error";
      return NextResponse.json({ success: false, error: msg }, { status: 500 });
    }
  };

  const templateCsv = async (request: NextRequest) => {
    const auth = await requireStaff(request);
    if (auth) return auth;
    const csv = productCsvTemplate(domain);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${domain}-template.csv"`,
      },
    });
  };

  return {
    list,
    create,
    getById,
    patchById,
    deleteById,
    exportCsv,
    validateImport,
    runImport,
    templateCsv,
  };
}