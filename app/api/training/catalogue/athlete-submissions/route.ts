export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";
import { athleteCatalogueSubmissionWhere } from "@/lib/gofast-publishing";

export async function GET(request: NextRequest) {
  const authErr = await assertStaffBearerAuth(request);
  if (authErr) return authErr;

  try {
    const workoutType = request.nextUrl.searchParams.get("workoutType")?.trim();
    const items = await prisma.workout_catalogue.findMany({
      where: athleteCatalogueSubmissionWhere(
        workoutType
          ? { workoutType: workoutType as import("@prisma/client").WorkoutType }
          : {}
      ),
      orderBy: [{ updatedAt: "desc" }],
    });

    const athleteIds = [
      ...new Set(items.map((i) => i.authorId).filter((id): id is string => Boolean(id))),
    ];
    const athletes =
      athleteIds.length > 0
        ? await prisma.athlete.findMany({
            where: { id: { in: athleteIds } },
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              gofastHandle: true,
            },
          })
        : [];
    const byId = new Map(athletes.map((a) => [a.id, a]));

    return NextResponse.json({
      success: true,
      items: items.map((item) => ({
        ...item,
        name: item.title,
        ownerAthlete:
          item.authorId && item.authorType === "ATHLETE"
            ? byId.get(item.authorId) ?? null
            : null,
      })),
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Server error";
    console.error("GET /api/training/catalogue/athlete-submissions", e);
    return NextResponse.json(
      { success: false, error: "Server error", details: msg },
      { status: 500 }
    );
  }
}