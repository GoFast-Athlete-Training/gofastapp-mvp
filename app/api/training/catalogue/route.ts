export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  assertStaffBearerAuth,
  getForwardedStaffId,
} from "@/lib/training/training-engine-auth";
import { newEntityId } from "@/lib/training/new-entity-id";
import { bodyToCatalogueRow } from "@/lib/training/catalogue-row";
import { publishedCatalogueWhere } from "@/lib/gofast-publishing";
import { allocateUniqueCatalogueSlug } from "@/lib/training/allocate-unique-catalogue-slug";
import { catalogueRowToPrismaWrite } from "@/lib/training/catalogue-prisma-map";

export async function GET(request: NextRequest) {
  const authErr = await assertStaffBearerAuth(request);
  if (authErr) return authErr;

  try {
    const slug = request.nextUrl.searchParams.get("slug")?.trim();
    const workoutType = request.nextUrl.searchParams.get("workoutType")?.trim();
    if (slug) {
      const row = await prisma.workout_catalogue.findFirst({
        where: publishedCatalogueWhere({
          slug,
          ...(workoutType
            ? { workoutType: workoutType as import("@prisma/client").WorkoutType }
            : {}),
        }),
      });
      return NextResponse.json({
        success: true,
        item: row ? { ...row, name: row.title } : row,
        matched: Boolean(row),
      });
    }

    const items = await prisma.workout_catalogue.findMany({
      where: publishedCatalogueWhere(),
      orderBy: [{ workoutType: "asc" }, { title: "asc" }],
    });
    return NextResponse.json({
      success: true,
      items: items.map((row) => ({ ...row, name: row.title })),
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Server error";
    console.error("GET /api/training/catalogue", e);
    return NextResponse.json(
      { success: false, error: "Server error", details: msg },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const authErr = await assertStaffBearerAuth(request);
  if (authErr) return authErr;
  const staffId = getForwardedStaffId(request);
  if (!staffId) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
    delete body.slug;
    const parsed = bodyToCatalogueRow(body);
    if (!parsed.ok) {
      return NextResponse.json({ success: false, error: parsed.error }, { status: 400 });
    }
    const d = parsed.data;
    delete d.slug;
    const slug = await allocateUniqueCatalogueSlug(d.title);
    const now = new Date();
    const item = await prisma.workout_catalogue.create({
      data: {
        id: newEntityId(),
        ...catalogueRowToPrismaWrite(d, { includeSlug: false }),
        slug,
        authorType: "STAFF",
        authorId: staffId,
        publishingStatus: "published",
        updatedAt: now,
      },
    });
    return NextResponse.json({ success: true, item });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Server error";
    console.error("POST /api/training/catalogue", e);
    return NextResponse.json(
      { success: false, error: "Server error", details: msg },
      { status: 500 }
    );
  }
}