import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { calendarDateKeyFromDateInput } from "@/lib/city-run/city-run-zoned-format";
import { isValidIanaTimezone } from "@/lib/city-run/normalize-event-timezone";
import { inferRegionSlugFromCitySlug } from "@/lib/region-slug";
import { publishedRaceWhere } from "@/lib/gofast-publishing";

export const dynamic = "force-dynamic";

const corsHeaders = {
  "Access-Control-Allow-Origin":
    process.env.NEXT_PUBLIC_COMPANY_APP_URL || "https://gofasthq.gofastcrushgoals.com",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders });
}

function generateCityRunId(): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 15);
  return `c${timestamp}${random}`;
}

type ShakeoutIn = {
  companyEventId?: string;
  windowIndex?: number;
  runDay?: string;
  startTimeHour?: number | null;
  startTimeMinute?: number | null;
  startTimePeriod?: string | null;
  title?: string;
  meetUpPoint?: string;
  meetUpPlaceId?: string | null;
  meetUpLat?: number | null;
  meetUpLng?: number | null;
  totalMiles?: number | null;
  pace?: string | null;
  description?: string | null;
  postRunActivity?: string | null;
};

/**
 * POST /api/city-runs/shakeouts/upsert
 * Legacy Company prodpush — upserts RACE_SHAKEOUT city_runs by registry + date + title.
 * No dedupe-key prune (hub-authored shakeouts share the same registry).
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const companyRaceId =
      typeof body.companyRaceId === "string" && body.companyRaceId.trim()
        ? body.companyRaceId.trim()
        : "";
    if (!companyRaceId) {
      return NextResponse.json(
        { success: false, error: "companyRaceId is required" },
        { status: 400, headers: corsHeaders }
      );
    }

    const citySlug =
      typeof body.citySlug === "string" && body.citySlug.trim()
        ? body.citySlug.trim().toLowerCase()
        : "unknown";

    const runClubIdRaw = body.runClubId;
    let runClubId: string | null =
      runClubIdRaw != null && String(runClubIdRaw).trim()
        ? String(runClubIdRaw).trim()
        : null;
    if (runClubId) {
      const club = await prisma.run_clubs.findUnique({
        where: { id: runClubId },
        select: { id: true },
      });
      if (!club) runClubId = null;
    }

    const shakeoutsIn = Array.isArray(body.shakeouts) ? body.shakeouts : [];
    if (shakeoutsIn.length === 0) {
      return NextResponse.json(
        { success: false, error: "shakeouts array is required" },
        { status: 400, headers: corsHeaders }
      );
    }

    const registries = await prisma.race_registry.findMany({
      where: publishedRaceWhere({ companyRaceId }),
      select: { id: true, timezone: true },
    });

    if (registries.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error:
            "No race_registry rows for this companyRaceId. Prodpush race registrations first.",
        },
        { status: 404, headers: corsHeaders }
      );
    }
    let synced = 0;
    const results: Array<{ cityRunId: string }> = [];

    for (const reg of registries) {
      for (const raw of shakeoutsIn as ShakeoutIn[]) {
        const calendarDateKey =
          typeof raw.runDay === "string" ? calendarDateKeyFromDateInput(raw.runDay) : null;
        if (!calendarDateKey) continue;

        const title =
          typeof raw.title === "string" && raw.title.trim()
            ? raw.title.trim().slice(0, 200)
            : "Shakeout";
        const meetUpPoint =
          typeof raw.meetUpPoint === "string" && raw.meetUpPoint.trim()
            ? raw.meetUpPoint.trim().slice(0, 500)
            : "Shakeout meetup";

        const existing = await prisma.city_runs.findFirst({
          where: {
            raceRegistryId: reg.id,
            cityRunType: "RACE_SHAKEOUT",
            runDay: calendarDateKey,
            title,
          },
          select: { id: true, timezone: true },
        });

        const registryTimezone = reg.timezone?.trim() ?? "";
        const seededTimezone =
          registryTimezone && isValidIanaTimezone(registryTimezone) ? registryTimezone : null;

        const common = {
          title,
          runDay: calendarDateKey,
          meetUpPoint,
          meetUpPlaceId:
            raw.meetUpPlaceId != null && String(raw.meetUpPlaceId).trim()
              ? String(raw.meetUpPlaceId).trim()
              : null,
          meetUpLat:
            raw.meetUpLat != null && Number.isFinite(raw.meetUpLat)
              ? raw.meetUpLat
              : null,
          meetUpLng:
            raw.meetUpLng != null && Number.isFinite(raw.meetUpLng)
              ? raw.meetUpLng
              : null,
          totalMiles:
            raw.totalMiles != null && Number.isFinite(raw.totalMiles)
              ? raw.totalMiles
              : null,
          pace: raw.pace != null && String(raw.pace).trim() ? String(raw.pace).trim() : null,
          description:
            raw.description != null && String(raw.description).trim()
              ? String(raw.description).trim()
              : null,
          postRunActivity:
            raw.postRunActivity != null && String(raw.postRunActivity).trim()
              ? String(raw.postRunActivity).trim()
              : null,
          startTimeHour: raw.startTimeHour ?? null,
          startTimeMinute: raw.startTimeMinute ?? null,
          startTimePeriod: raw.startTimePeriod?.trim().toUpperCase() || null,
          citySlug,
          regionSlug: inferRegionSlugFromCitySlug(citySlug),
          raceRegistryId: reg.id,
          runClubId,
          runSeriesId: null,
          workflowStatus: "DEVELOP" as const,
          cityRunType: "RACE_SHAKEOUT" as const,
          updatedAt: new Date(),
        };

        if (existing) {
          const updateData = { ...common };
          if (!existing.timezone?.trim() && seededTimezone) {
            Object.assign(updateData, { timezone: seededTimezone });
          }
          await prisma.city_runs.update({
            where: { id: existing.id },
            data: updateData,
          });
          results.push({ cityRunId: existing.id });
        } else {
          const id = generateCityRunId();
          await prisma.city_runs.create({
            data: {
              id,
              ...common,
              timezone: seededTimezone,
            },
          });
          results.push({ cityRunId: id });
        }
        synced++;
      }
    }

    const response = NextResponse.json({
      success: true,
      synced,
      pruned: 0,
      results,
    });
    Object.entries(corsHeaders).forEach(([k, v]) => response.headers.set(k, v));
    return response;
  } catch (error: unknown) {
    const err = error as { message?: string };
    console.error("[city-runs/shakeouts/upsert]", err);
    return NextResponse.json(
      { success: false, error: err?.message ?? "Failed to upsert shakeouts" },
      { status: 500, headers: corsHeaders }
    );
  }
}
