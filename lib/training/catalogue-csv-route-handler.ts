import { NextRequest, NextResponse } from "next/server";
import {
  assertStaffBearerAuth,
  getForwardedStaffId,
} from "@/lib/training/training-engine-auth";
import {
  importCatalogueCsvRecords,
  parseCatalogueImportRecords,
} from "@/lib/training/catalogue-csv-import";

export async function handleCatalogueCsvImport(request: NextRequest): Promise<NextResponse> {
  const authErr = await assertStaffBearerAuth(request);
  if (authErr) return authErr;
  const staffId = getForwardedStaffId(request);
  if (!staffId) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { csv?: string; rows?: Record<string, string>[] };
    let records = body.rows?.length ? body.rows : [];
    let parseErrors: string[] = [];
    if (records.length === 0 && typeof body.csv === "string") {
      const parsed = parseCatalogueImportRecords(body.csv);
      records = parsed.records;
      parseErrors = parsed.errors;
    }
    if (records.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: parseErrors[0] ?? "csv or rows required",
          errors: parseErrors.map((error, index) => ({ index, error })),
        },
        { status: 400 }
      );
    }

    const result = await importCatalogueCsvRecords(records, staffId);
    const allErrors = [
      ...parseErrors.map((error, index) => ({ index, error })),
      ...result.errors,
    ];
    if (allErrors.length > 0 && result.created === 0 && result.updated === 0) {
      return NextResponse.json(
        { success: false, created: 0, updated: 0, errors: allErrors },
        { status: 400 }
      );
    }
    return NextResponse.json({
      success: allErrors.length === 0,
      created: result.created,
      updated: result.updated,
      errors: allErrors.length > 0 ? allErrors : undefined,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Server error";
    console.error("POST /api/training/catalogue/csv/import", e);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}