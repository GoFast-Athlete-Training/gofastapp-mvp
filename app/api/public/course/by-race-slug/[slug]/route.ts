export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { publishedRaceWhere } from "@/lib/gofast-publishing";
import {
  loadProdCourseGraphForRegistry,
  serializePublicProdCourse,
} from "@/lib/races/prod-course-graph";

/**
 * GET /api/public/course/by-race-slug/[slug]
 * Public course graph from prod (SOT).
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

    const race = await prisma.race_registry.findFirst({
      where: publishedRaceWhere({
        slug: { equals: trimmed, mode: "insensitive" },
      }),
      select: { id: true },
    });
    if (!race) {
      return NextResponse.json(
        { success: false, error: "Race not found", code: "NOT_FOUND", slug: trimmed },
        { status: 404 },
      );
    }

    const course = await loadProdCourseGraphForRegistry(race.id);
    if (!course) {
      return NextResponse.json(
        { success: false, error: "Course not found", code: "NOT_FOUND", slug: trimmed },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
      course: serializePublicProdCourse(course),
    });
  } catch (error) {
    console.error("GET /api/public/course/by-race-slug:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch course" },
      { status: 500 },
    );
  }
}
