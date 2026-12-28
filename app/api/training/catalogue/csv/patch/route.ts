export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";
import { publishedCatalogueWhere } from "@/lib/gofast-publishing";
import { catalogueRowToPrismaWrite } from "@/lib/training/catalogue-prisma-map";
import { bodyToCatalogueRow } from "@/lib/training/catalogue-row";
import { parseCatalogueCsv, csvRecordToCatalogueBody } from "@/lib/training/catalogue-csv";

export async function POST(request: NextRequest) {
  const authErr = await assertStaffBearerAuth(request);
  if (authErr) return authErr;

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
    let updated = 0;
    const unchanged = 0;

    await prisma.$transaction(async (tx) => {
      for (let i = 0; i < records.length; i++) {
        const record = records[i]!;
        const id = record.id?.trim();
        const slug = record.slug?.trim();
        if (!id && !slug) {
          errors.push({ index: i, error: "Patch rows require id or slug" });
          continue;
        }

        const existing = await tx.workout_catalogue.findFirst({
          where: publishedCatalogueWhere(id ? { id } : { slug }),
        });
        if (!existing) {
          errors.push({ index: i, error: "Published catalogue row not found" });
          continue;
        }

        const rawBody = csvRecordToCatalogueBody(record);
        if (!rawBody.title && existing.title) rawBody.title = existing.title;
        if (!rawBody.workoutType && existing.workoutType) {
          rawBody.workoutType = existing.workoutType;
        }
        const parsed = bodyToCatalogueRow(rawBody);
        if (!parsed.ok) {
          errors.push({ index: i, error: parsed.error });
          continue;
        }

        const { title: _patchTitle, workoutType: _patchType, ...patch } = catalogueRowToPrismaWrite(
          parsed.data,
          { includeSlug: false }
        );
        void _patchTitle;
        void _patchType;
        await tx.workout_catalogue.update({
          where: { id: existing.id },
          data: { ...patch, updatedAt: new Date() },
        });
        updated++;
      }
    });

    if (errors.length > 0) {
      return NextResponse.json({ success: false, errors, updated, unchanged }, { status: 400 });
    }
    return NextResponse.json({ success: true, updated, unchanged });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Server error";
    console.error("POST /api/training/catalogue/csv/patch", e);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}