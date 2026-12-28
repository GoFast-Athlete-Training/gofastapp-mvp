export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  findRegistryByNameAndDate,
  findStaffPromotedRegistryByNameAndDate,
} from "@/lib/race-registry-identity";
import { userScopedRegistryWhere } from "@/lib/gofast-publishing";
import { requireAthleteFromBearer } from "@/lib/training/require-athlete";

const PRESET_BY_KEY: Record<
  string,
  { distanceLabel: string; distanceMeters: number }
> = {
  "5k": { distanceLabel: "5K", distanceMeters: 5000 },
  "10k": { distanceLabel: "10K", distanceMeters: 10000 },
  "10m": { distanceLabel: "10 Mile", distanceMeters: 16093 },
  half: { distanceLabel: "Half Marathon", distanceMeters: 21097 },
  marathon: { distanceLabel: "Marathon", distanceMeters: 42195 },
  ultra: { distanceLabel: "Ultra", distanceMeters: 80467 },
};

function generateId(): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 15);
  return `c${timestamp}${random}`;
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAthleteFromBearer(request);
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await request.json();
    const { name, raceType, date, city, state, country } = body;

    if (!name || !date) {
      return NextResponse.json(
        { success: false, error: "Race name and date are required" },
        { status: 400 }
      );
    }

    const finalRaceType = (raceType?.toLowerCase() || "5k") as string;
    const preset =
      PRESET_BY_KEY[finalRaceType] ?? PRESET_BY_KEY["5k"];

    const raceDate = new Date(date);
    raceDate.setUTCHours(0, 0, 0, 0);

    let race =
      (await findStaffPromotedRegistryByNameAndDate(
        prisma,
        name.trim(),
        raceDate
      )) ??
      (await findRegistryByNameAndDate(prisma, name.trim(), raceDate, {
        ...userScopedRegistryWhere({ companyRaceId: null }),
        authorId: auth.athlete.id,
      }));

    if (!race) {
      race = await prisma.race_registry.create({
        data: {
          id: generateId(),
          name: name.trim(),
          distanceLabel: preset.distanceLabel,
          distanceMeters: preset.distanceMeters,
          raceDate: raceDate,
          city: city || null,
          state: state || null,
          country: country || "USA",
          authorType: "ATHLETE",
          authorId: auth.athlete.id,
          publishingStatus: "usergenerated",
          updatedAt: new Date(),
        },
      });
    }

    return NextResponse.json({
      success: true,
      race: {
        id: race.id,
        name: race.name,
        distanceLabel: race.distanceLabel,
        distanceMeters: race.distanceMeters,
        raceDate: race.raceDate,
        city: race.city,
        state: race.state,
        country: race.country,
      },
    });
  } catch (error: unknown) {
    console.error("❌ RACE CREATE: Error:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      {
        success: false,
        error: "Failed to create race",
        details: message,
      },
      { status: 500 }
    );
  }
}