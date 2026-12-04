export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { addCalendarDays, dateKeyFromDate } from "@/lib/calendar-date";
import { metersToMiles } from "@/lib/pace-utils";
import { getPrimaryAthleteRaceForAthlete } from "@/lib/athlete-race-goal";
import { goalRaceRegistryId } from "@/lib/goal-race-display";

function normalizeSlug(raw: string): string {
  return (raw || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * GET /api/training/public/[slug]
 * Public. Resolves workouts.slug to share page payload.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug: raw } = await params;
    const slug = normalizeSlug(raw || "");
    if (!slug) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const workout = await prisma.workouts.findFirst({
      where: { slug },
      include: {
        segments: { orderBy: { stepOrder: "asc" } },
        Athlete: {
          select: {
            firstName: true,
            lastName: true,
            gofastHandle: true,
            photoURL: true,
            city: true,
            state: true,
            primarySport: true,
            bio: true,
          },
        },
        city_runs: {
          orderBy: { runDay: "desc" },
          take: 5,
          select: {
            id: true,
            slug: true,
            title: true,
            runDay: true,
            citySlug: true,
            meetUpPoint: true,
            meetUpStreetAddress: true,
            meetUpCity: true,
            meetUpState: true,
            startTimeHour: true,
            startTimeMinute: true,
            startTimePeriod: true,
            timezone: true,
            workflowStatus: true,
          },
        },
      },
    });

    if (!workout) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const primaryRace = workout.athleteId
      ? await getPrimaryAthleteRaceForAthlete(workout.athleteId)
      : null;

    const goalRace = primaryRace;

    const fromDay = addCalendarDays(dateKeyFromDate(new Date()), -1);
    const upcoming =
      workout.city_runs.find((run) => run.runDay >= fromDay) ?? workout.city_runs[0] ?? null;

    return NextResponse.json({
      success: true,
      workout: {
        id: workout.id,
        title: workout.title,
        workoutType: workout.workoutType,
        description: workout.description,
        estimatedDistanceInMeters: workout.estimatedDistanceInMeters,
        slug: workout.slug,
        segments: workout.segments.map((s) => ({
          id: s.id,
          stepOrder: s.stepOrder,
          title: s.title,
          durationType: s.durationType,
          durationValue: s.durationValue,
          repeatCount: s.repeatCount,
          notes: s.notes,
        })),
      },
      athlete: workout.Athlete
        ? {
            firstName: workout.Athlete.firstName,
            lastName: workout.Athlete.lastName,
            gofastHandle: workout.Athlete.gofastHandle,
            photoURL: workout.Athlete.photoURL,
            city: workout.Athlete.city,
            state: workout.Athlete.state,
            primarySport: workout.Athlete.primarySport,
            bio: workout.Athlete.bio,
          }
        : null,
      goal: primaryRace
        ? {
            id: primaryRace.id,
            name: primaryRace.goalName,
            distance: primaryRace.goalDistance ?? "",
            goalTime: primaryRace.goalTime,
            targetByDate: primaryRace.raceDate.toISOString(),
            raceRegistryId: goalRaceRegistryId(primaryRace),
          }
        : null,
      goalRace: goalRace
        ? {
            id: goalRace.raceRegistryId,
            name: goalRace.name,
            slug: goalRace.slug,
            raceDate: goalRace.raceDate.toISOString(),
            city: goalRace.city,
            state: goalRace.state,
            distanceMeters: goalRace.distanceMeters,
            distanceLabel: goalRace.distanceLabel,
            distanceMiles:
              goalRace.distanceMeters != null
                ? metersToMiles(goalRace.distanceMeters)
                : null,
          }
        : null,
      cityRun: upcoming
        ? {
            id: upcoming.id,
            slug: upcoming.slug,
            title: upcoming.title,
            runDay: upcoming.runDay,
            timezone: upcoming.timezone,
            citySlug: upcoming.citySlug,
            meetUpPoint: upcoming.meetUpPoint,
            meetUpStreetAddress: upcoming.meetUpStreetAddress,
            meetUpCity: upcoming.meetUpCity,
            meetUpState: upcoming.meetUpState,
            startTimeHour: upcoming.startTimeHour,
            startTimeMinute: upcoming.startTimeMinute,
            startTimePeriod: upcoming.startTimePeriod,
            gorunPath: `/gorun/${upcoming.id}`,
          }
        : null,
    });
  } catch (e: unknown) {
    console.error("GET /api/training/public/[slug]", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
