export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAthleteFromBearer } from "@/lib/training/require-athlete";
import { athleteLibraryWhere } from "@/lib/training/athlete-catalogue-create";

/**
 * DELETE /api/workouts/athlete-catalogue/[id]
 * Remove an athlete-owned catalogue definition (not workout instances).
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAthleteFromBearer(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await params;
    const row = await prisma.workout_catalogue.findFirst({
      where: athleteLibraryWhere(auth.athlete.id, { id }),
      select: { id: true },
    });
    if (!row) {
      return NextResponse.json({ error: "Workout not found" }, { status: 404 });
    }

    await prisma.workout_catalogue.delete({ where: { id: row.id } });
    return NextResponse.json({ ok: true });
  } catch (e: unknown) {
    console.error("DELETE /api/workouts/athlete-catalogue/[id]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}