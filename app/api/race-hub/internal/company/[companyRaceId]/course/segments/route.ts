export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveActiveRaceByCompanyRaceId } from "@/lib/race-hub-internal-company";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";
import {
  loadProdCourseGraphById,
  parseProdCourseSegments,
  replaceProdCourseSegments,
  serializePublicProdCourse,
} from "@/lib/races/prod-course-graph";

/** POST — wipe-and-replace prod course segments (and registry compat rows). */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ companyRaceId: string }> },
) {
  try {
    const unauthorized = await assertStaffBearerAuth(request);
    if (unauthorized) return unauthorized;

    const { companyRaceId } = await params;
    if (!companyRaceId?.trim()) {
      return NextResponse.json({ error: "companyRaceId required" }, { status: 400 });
    }

    const race = await resolveActiveRaceByCompanyRaceId(companyRaceId);
    if (!race) {
      return NextResponse.json({ error: "Race not found" }, { status: 404 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      courseId?: unknown;
      segments?: unknown;
    };
    if (!Array.isArray(body.segments)) {
      return NextResponse.json(
        { success: false, error: "segments array required" },
        { status: 400 },
      );
    }

    const courseIdFromBody =
      typeof body.courseId === "string" && body.courseId.trim()
        ? body.courseId.trim()
        : null;
    const courseId = courseIdFromBody || race.courseId;
    if (!courseId) {
      return NextResponse.json(
        { success: false, error: "courseId required — save the course first" },
        { status: 400 },
      );
    }

    const exists = await prisma.race_courses.findUnique({
      where: { id: courseId },
      select: { id: true },
    });
    if (!exists) {
      return NextResponse.json(
        { success: false, error: "Course not found on prod" },
        { status: 404 },
      );
    }

    const rows = parseProdCourseSegments(body.segments);
    await replaceProdCourseSegments({
      courseId,
      raceRegistryId: race.id,
      segments: rows,
    });

    const course = await loadProdCourseGraphById(courseId);
    return NextResponse.json({
      success: true,
      courseId,
      segments: course?.segments ?? rows,
      course: course ? serializePublicProdCourse(course) : null,
    });
  } catch (err) {
    console.error("internal company course segments POST:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
