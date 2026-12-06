export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { requireAthleteFromBearer } from "@/lib/training/require-athlete";
import { prisma } from "@/lib/prisma";
import { resolveMyRacePlannerDistance } from "@/lib/races/myrace-planner-distance";
import { resolveGoalRacePace } from "@/lib/training/goal-pace-calculator";
import { RACE_DISTANCES_MILES } from "@/lib/workout-generator/pace-calculator";
import { normalizeDistanceForPace, deriveGoalPaces } from "@/lib/pace-utils";
import {
  generateRacePlanWithOpenAI,
  type RacePlanAiCourseSegment,
} from "@/lib/races/race-plan-ai-build";

/** POST — build race-day plan from athlete intent + course guide context. */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireAthleteFromBearer(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await request.json();
    const athleteRaceId =
      typeof body.athleteRaceId === "string" ? body.athleteRaceId.trim() : "";
    const intentText =
      typeof body.intentText === "string" ? body.intentText.trim() : "";
    const bodyGoalTime =
      typeof body.goalTime === "string" ? body.goalTime.trim() : "";

    if (!athleteRaceId) {
      return NextResponse.json({ error: "athleteRaceId is required" }, { status: 400 });
    }
    if (!intentText) {
      return NextResponse.json(
        { error: "intentText is required — describe how you want to run this race." },
        { status: 400 }
      );
    }

    const athleteRace = await prisma.athlete_races.findFirst({
      where: { id: athleteRaceId, athleteId: auth.athlete.id },
      select: {
        id: true,
        name: true,
        raceRegistryId: true,
        distanceLabel: true,
        distanceMeters: true,
        goalTime: true,
        goalRacePace: true,
        race_registry: {
          select: {
            name: true,
            distanceLabel: true,
            distanceMeters: true,
            course_segments: {
              orderBy: { order: "asc" },
              select: {
                order: true,
                name: true,
                mileMarker: true,
                description: true,
                runTip: true,
                guideLandmarks: true,
                guideWater: true,
                guideElevation: true,
              },
            },
          },
        },
      },
    });

    if (!athleteRace) {
      return NextResponse.json({ error: "Race signup not found" }, { status: 404 });
    }

    const registry = athleteRace.race_registry;
    const raceName = registry?.name?.trim() || athleteRace.name?.trim() || "Race";
    const distanceLabel =
      athleteRace.distanceLabel ?? registry?.distanceLabel ?? null;
    const distanceMeters =
      athleteRace.distanceMeters ?? registry?.distanceMeters ?? null;

    const plannerDistance = resolveMyRacePlannerDistance({
      registryMeters: distanceMeters,
      registryLabel: distanceLabel,
      raceName,
    });

    let totalMiles =
      plannerDistance.distanceMeters != null && plannerDistance.distanceMeters > 0
        ? plannerDistance.distanceMeters / 1609.344
        : 0;
    if (totalMiles <= 0) {
      const key = normalizeDistanceForPace(plannerDistance.distanceLabel ?? "5k", null);
      totalMiles = RACE_DISTANCES_MILES[key] ?? RACE_DISTANCES_MILES["5k"];
    }

    const goalTimeDisplay =
      bodyGoalTime ||
      athleteRace.goalTime?.trim() ||
      "";
    if (!goalTimeDisplay) {
      return NextResponse.json(
        { error: "Set a goal finish time on this race before building with AI." },
        { status: 400 }
      );
    }

    const resolved = resolveGoalRacePace({
      goalTime: goalTimeDisplay,
      dbGoalRacePaceSecPerMile: athleteRace.goalRacePace ?? null,
      distanceMeters: plannerDistance.distanceMeters ?? distanceMeters,
      distanceLabel: plannerDistance.distanceLabel ?? distanceLabel,
      raceName,
    });

    let goalPaceSecPerMi = resolved.goalPaceSecPerMile;
    if (goalPaceSecPerMi == null) {
      try {
        const d = deriveGoalPaces({
          distance: distanceLabel ?? "5k",
          goalTime: goalTimeDisplay,
          distanceMiles: totalMiles,
        });
        goalPaceSecPerMi = d.goalRacePace ?? null;
      } catch {
        goalPaceSecPerMi = null;
      }
    }

    if (goalPaceSecPerMi == null || goalPaceSecPerMi <= 0) {
      return NextResponse.json(
        { error: "Could not resolve goal pace from your finish time." },
        { status: 400 }
      );
    }

    const segments: RacePlanAiCourseSegment[] =
      registry?.course_segments?.map((s) => ({
        order: s.order,
        name: s.name,
        mileMarker: s.mileMarker,
        description: s.description,
        runTip: s.runTip,
        guideLandmarks: s.guideLandmarks,
        guideWater: s.guideWater,
        guideElevation: s.guideElevation,
      })) ?? [];

    const planJson = await generateRacePlanWithOpenAI({
      intentText,
      goalTimeDisplay,
      goalPaceSecPerMi,
      totalMiles,
      raceName,
      segments,
    });

    return NextResponse.json({ planJson });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Failed to build race plan";
    console.error("POST /api/races/race-plan/ai-build", e);
    const status = msg.includes("not configured") ? 503 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}