export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  assertStaffBearerAuth,
  getForwardedStaffId,
} from "@/lib/training/training-engine-auth";
import { newEntityId } from "@/lib/training/new-entity-id";
import { allocateUniqueCatalogueSlug } from "@/lib/training/allocate-unique-catalogue-slug";
import { catalogueRowToPrismaWrite } from "@/lib/training/catalogue-prisma-map";
import { findStaffCatalogueByNameAndType } from "@/lib/training/staff-catalogue-lookup";
import { parseCatalogueCsv, parseCsvCatalogueRow } from "@/lib/training/catalogue-csv";

export async function POST(request: NextRequest) {
  const authErr = await assertStaffBearerAuth(request);
  if (authErr) return authErr;
  const staffId = getForwardedStaffId(request);
  if (!staffId) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { csv?: string; rows?: Record<string, string>[] };
    const records = body.rows?.length
      ? body.rows
      : typeof body.csv === "string"
        ? parseCatalogueCsv(body.csv)
        : [];
    if (records.length === 0) {
      return NextResponse.json(
        { success: false, error: "csv or rows required" },
        { status: 400 }
      );
    }

    const errors: { index: number; error: string }[] = [];
    const parsedRows: import("@/lib/training/catalogue-row").CatalogueRowInput[] = [];

    for (let i = 0; i < records.length; i++) {
      const result = parseCsvCatalogueRow(records[i]!, i);
      if (!result.ok) errors.push({ index: result.index, error: result.error });
      else parsedRows.push(result.data);
    }
    if (errors.length > 0) {
      return NextResponse.json({ success: false, errors }, { status: 400 });
    }

    const created: string[] = [];
    await prisma.$transaction(async (tx) => {
      for (const d of parsedRows) {
        const dup = await findStaffCatalogueByNameAndType(d.title, d.workoutType, tx);
        if (dup) {
          throw new Error(`Duplicate published title+type: ${d.title} (${d.workoutType})`);
        }
        const slug = await allocateUniqueCatalogueSlug(d.title, tx);
        const row = await tx.workout_catalogue.create({
          data: {
            id: newEntityId(),
            ...catalogueRowToPrismaWrite(d, { includeSlug: false }),
            slug,
            authorType: "STAFF",
            authorId: staffId,
            publishingStatus: "published",
            updatedAt: new Date(),
          },
        });
        created.push(row.id);
      }
    });

    return NextResponse.json({ success: true, created: created.length, ids: created });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Server error";
    console.error("POST /api/training/catalogue/csv/create", e);
    return NextResponse.json(
      { success: false, error: msg },
      { status: msg.startsWith("Duplicate") ? 409 : 500 }
    );
  }
}