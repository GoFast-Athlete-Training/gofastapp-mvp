export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import {
  loadProdCourseGraphBySlug,
  serializePublicProdCourse,
} from "@/lib/races/prod-course-graph";

/**
 * GET /api/public/course/by-slug/[slug]
 * Legacy public key — prefer by-race-slug. Prod race_courses.slug.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await params;
    const trimmed = slug?.trim();
    if (!trimmed) {
      return NextResponse.json(
        { success: false, error: "slug is required", code: "SLUG_REQUIRED" },
        { status: 400 },
      );
    }

    const course = await loadProdCourseGraphBySlug(trimmed);
    if (!course) {
      return NextResponse.json(
        { success: false, error: "Course not found", code: "NOT_FOUND" },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
      course: serializePublicProdCourse(course),
    });
  } catch (error) {
    console.error("GET /api/public/course/by-slug:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch course" },
      { status: 500 },
    );
  }
}
