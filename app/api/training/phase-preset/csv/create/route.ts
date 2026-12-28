export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import {
  createPhaseCatalogRows,
  parsePhaseCatalogCsv,
} from "@/lib/training/phase-preset-catalog-csv";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";

export async function POST(request: NextRequest) {
  const authErr = await assertStaffBearerAuth(request);
  if (authErr) return authErr;

  const body = (await request.json().catch(() => ({}))) as {
    csv?: string;
    rows?: Record<string, string>[];
  };
  const parsed =
    body.rows?.length
      ? { rows: body.rows, errors: [] as string[] }
      : typeof body.csv === "string"
        ? parsePhaseCatalogCsv(body.csv)
        : { rows: [], errors: ["csv or rows required"] };
  if (parsed.errors.length > 0) {
    return NextResponse.json({ success: false, error: parsed.errors.join("; ") }, { status: 400 });
  }
  if (parsed.rows.length === 0) {
    return NextResponse.json({ success: false, error: "csv or rows required" }, { status: 400 });
  }

  const result = await createPhaseCatalogRows(parsed.rows);
  if (result.errors.length > 0) {
    return NextResponse.json(
      { success: false, created: result.created, errors: result.errors },
      { status: 400 },
    );
  }
  return NextResponse.json({ success: true, created: result.created });
}
