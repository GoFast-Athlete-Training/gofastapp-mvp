export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";
import { bodyToCatalogueRow } from "@/lib/training/catalogue-row";
import { catalogueRowToPrismaWrite } from "@/lib/training/catalogue-prisma-map";
import { publishedCatalogueWhere } from "@/lib/gofast-publishing";

type RouteCtx = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, ctx: RouteCtx) {
  const authErr = await assertStaffBearerAuth(request);
  if (authErr) return authErr;

  const { id } = await ctx.params;
  if (!id) {
    return NextResponse.json({ success: false, error: "Missing id" }, { status: 400 });
  }

  try {
    const item = await prisma.workout_catalogue.findFirst({
      where: publishedCatalogueWhere({ id }),
    });
    if (!item) {
      return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true, item: { ...item, name: item.title } });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Server error";
    console.error("GET /api/training/catalogue/[id]", e);
    return NextResponse.json(
      { success: false, error: "Server error", details: msg },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest, ctx: RouteCtx) {
  const authErr = await assertStaffBearerAuth(request);
  if (authErr) return authErr;

  const { id } = await ctx.params;
  if (!id) {
    return NextResponse.json({ success: false, error: "Missing id" }, { status: 400 });
  }

  try {
    const existing = await prisma.workout_catalogue.findFirst({
      where: publishedCatalogueWhere({ id }),
    });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
    }

    const body = (await request.json()) as Record<string, unknown>;
    delete body.slug;
    const parsed = bodyToCatalogueRow(body);
    if (!parsed.ok) {
      return NextResponse.json({ success: false, error: parsed.error }, { status: 400 });
    }
    const d = parsed.data;
    delete d.slug;
    const now = new Date();
    const item = await prisma.workout_catalogue.update({
      where: { id },
      data: {
        ...catalogueRowToPrismaWrite(d, { includeSlug: false }),
        updatedAt: now,
      },
    });
    return NextResponse.json({ success: true, item });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Server error";
    console.error("PUT /api/training/catalogue/[id]", e);
    if (String(msg).includes("Record to update not found")) {
      return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
    }
    return NextResponse.json(
      { success: false, error: "Server error", details: msg },
      { status: 500 }
    );
  }
}

/** Training Manage saves with PATCH and proxies that method here. */
export async function PATCH(request: NextRequest, ctx: RouteCtx) {
  return PUT(request, ctx);
}

export async function DELETE(request: NextRequest, ctx: RouteCtx) {
  const authErr = await assertStaffBearerAuth(request);
  if (authErr) return authErr;

  const { id } = await ctx.params;
  if (!id) {
    return NextResponse.json({ success: false, error: "Missing id" }, { status: 400 });
  }

  try {
    const existing = await prisma.workout_catalogue.findFirst({
      where: publishedCatalogueWhere({ id }),
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
    }
    await prisma.workout_catalogue.delete({ where: { id: existing.id } });
    return NextResponse.json({ success: true });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Server error";
    console.error("DELETE /api/training/catalogue/[id]", e);
    if (String(msg).includes("Record to delete does not exist")) {
      return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
    }
    return NextResponse.json(
      { success: false, error: "Server error", details: msg },
      { status: 500 }
    );
  }
}
