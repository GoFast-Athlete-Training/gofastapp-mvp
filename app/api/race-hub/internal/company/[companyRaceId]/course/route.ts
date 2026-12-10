export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { resolveActiveRaceByCompanyRaceId } from "@/lib/race-hub-internal-company";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";
import {
  loadProdCourseGraphForRegistry,
  serializePublicProdCourse,
  upsertProdCourseGraph,
} from "@/lib/races/prod-course-graph";

/** GET — prod course graph for this registry (hub SOT). */
export async function GET(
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

    const course = await loadProdCourseGraphForRegistry(race.id);
    if (!course) {
      return NextResponse.json({ success: true, course: null, legs: [] });
    }

    return NextResponse.json({
      success: true,
      course: serializePublicProdCourse(course),
      courseId: course.id,
      legs: course.legs,
    });
  } catch (err) {
    console.error("internal company course GET:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

/** PUT — upsert prod race_courses (same-id) + registry.courseId. */
export async function PUT(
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

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const coursePayload = (body.course ?? body) as Record<string, unknown>;
    const courseId =
      (typeof body.courseId === "string" && body.courseId.trim()) ||
      (typeof body.id === "string" && body.id.trim()) ||
      (typeof coursePayload.id === "string" && coursePayload.id.trim()) ||
      "";
    const courseName =
      (typeof coursePayload.name === "string" && coursePayload.name.trim()) ||
      race.name;
    if (!courseId) {
      return NextResponse.json(
        { success: false, error: "courseId required (same-id with Race Manage)" },
        { status: 400 },
      );
    }
    if (!courseName) {
      return NextResponse.json(
        { success: false, error: "course name required" },
        { status: 400 },
      );
    }

    const course = await upsertProdCourseGraph({
      raceRegistryId: race.id,
      courseId,
      courseName,
      sport: body.sport,
      transitionLabel: body.transitionLabel,
      notes: body.notes,
      course: coursePayload,
      segments: body.segments,
    });

    return NextResponse.json({
      success: true,
      courseId: course.id,
      course: serializePublicProdCourse(course),
      legs: course.legs,
    });
  } catch (err) {
    console.error("internal company course PUT:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
