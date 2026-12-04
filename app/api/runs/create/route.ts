import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { saveRunClub } from "@/lib/save-runclub";
import { normalizeWebsiteUrl, normalizeStravaUrl, normalizeInstagramUrl } from "@/lib/runclub-urls";
import { generateUniqueCityRunSlug } from "@/lib/slug-utils";
import { findExistingRun } from "@/lib/run-duplicate-check";
import { parseRunTotalMiles } from "@/lib/parse-run-total-miles";
import { toCanonicalDayOfWeek } from "@/lib/utils/dayOfWeekConverter";
import { resolveCityRunType } from "@/lib/city-run-type";
import {
  calendarDateKeyFromDateInput,
  cityRunStorageDateFromCalendarKey,
} from "@/lib/city-run/city-run-zoned-format";
import { autoRsvpHostRole } from "@/lib/host-run-rsvp";
import { stampPlannedWorkoutCityRun } from "@/lib/city-run/stamp-planned-city-run";
import { resolveWorkoutTargetForAthlete } from "@/lib/training/workout-or-planned-resolve";
import { inferRegionSlugFromCitySlug } from "@/lib/region-slug";
import { cityRunTypeForWrite } from "@/lib/city-run-type";
import { resolveActiveRaceByCompanyRaceId } from "@/lib/race-hub-internal-company";
import { partnerExtrasForWrite } from "@/lib/runmanage/partner-extras";
import { runBrandStampFieldsFromBody } from "@/lib/runmanage/run-brand-stamp";
import { CityRunTimezoneRequiredError } from "@/lib/city-run/city-run-starts-at-setter";
import { stampCityRunStartsAtOnCreateData } from "@/lib/city-run/stamp-city-run-write";
import {
  associatedRunClubIdFromBody,
  syncCityRunClubAssociation,
} from "@/lib/city-run/club-association";
import {
  normalizeRegistrationUrl,
  registrationRequiredFromBody,
} from "@/lib/shakeout-registration";

export const dynamic = "force-dynamic";

// Generate a simple unique ID (cuid-like format)
function generateId(): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 15);
  return `c${timestamp}${random}`;
}

function isMissingCityRunsColumn(error: any) {
  return (
    error?.code === 'P2022' &&
    typeof error?.message === 'string' &&
    error.message.includes('city_runs.')
  );
}

const UNSUPPORTED_CITY_RUN_FIELDS = [
  'postRunActivity',
  'stravaEventUrl',
  'stravaText',
  'webUrl',
  'webText',
  'igPostText',
  'igPostGraphic',
] as const;

function slugifyCity(city: string): string {
  return city
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeCitySlug(city: string | null, stateValue: string | null): string {
  if (!city) return "";

  const normalizedCity = city.toLowerCase().trim();
  const normalizedState = (stateValue || "").toUpperCase().trim();

  if (
    normalizedCity === "district of columbia" ||
    normalizedCity === "dc" ||
    ((normalizedCity === "washington" || normalizedCity === "washington dc" || normalizedCity === "washington, dc") &&
      normalizedState === "DC")
  ) {
    return "dc";
  }

  return slugifyCity(city);
}

// CORS headers for GoFastCompany
const corsHeaders = {
  'Access-Control-Allow-Origin': process.env.NEXT_PUBLIC_COMPANY_APP_URL || 'https://gofasthq.gofastcrushgoals.com',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-gofast-staff-id',
  'Access-Control-Max-Age': '86400',
};

// Handle OPTIONS preflight request
export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: corsHeaders,
  });
}

/**
 * POST /api/runs/create
 * Create a new CityRun (public or private)
 * Called from GoFastCompany admin interface
 * 
 * CityRun is a universal run system - can be public (runClubId set) or private (runCrewId set)
 */
export async function POST(request: NextRequest) {
  try {
    const staffHeader = request.headers.get("x-gofast-staff-id")?.trim();
    if (staffHeader) {
      const { assertStaffBearerAuth } = await import("@/lib/training/training-engine-auth");
      const authErr = await assertStaffBearerAuth(request);
      if (authErr) return authErr;
    }

    const body = await request.json();

    let runManageStaffId: string | null = null;
    let runManageAthleteId: string | null = null;
    if (!staffHeader) {
      const { assertRunManageAuth, staffGeneratedIdFromAuth } = await import(
        "@/lib/runmanage/require-run-manage-auth"
      );
      const runManageAuth = await assertRunManageAuth(request);
      if (runManageAuth instanceof NextResponse) {
        const hasBodyActor =
          typeof body.staffGeneratedId === "string" ||
          typeof body.staffId === "string" ||
          typeof body.athleteGeneratedId === "string";
        if (!hasBodyActor) {
          return runManageAuth;
        }
      } else {
        runManageStaffId = staffGeneratedIdFromAuth(runManageAuth);
        if (runManageAuth.mode === "athlete" && !runManageStaffId) {
          runManageAthleteId = runManageAuth.athleteId;
        }
      }
    }

    const {
      citySlug, // City slug (e.g., "boston", "new-york") - extracted from Google Maps or user input
      cityName, // Optional: City name for slug generation if slug not provided
      state, // Optional: State abbreviation for slug generation
      runCrewId,
      runClubSlug, // @deprecated: Use runClub object instead
      runClub, // Full RunClub object from GoFastCompany (id, name, logoUrl, city, slug)
      staffGeneratedId: bodyStaffGeneratedId,
      athleteGeneratedId: bodyAthleteGeneratedId,
      title,
      dayOfWeek,
      date,
      startTimeHour,
      startTimeMinute,
      startTimePeriod,
      timezone,
      meetUpPoint,
      meetUpStreetAddress,
      meetUpCity,
      meetUpState,
      meetUpZip,
      routeNeighborhood,
      runType,
      workoutDescription,
      directionsText,
      meetUpPlaceId,
      meetUpLat,
      meetUpLng,
      endPoint,
      endStreetAddress,
      endCity,
      endState,
      totalMiles,
      pace,
      stravaMapUrl,
      description,
      postRunActivity,
      routePhotos,
      mapImageUrl,
      staffNotes,
      stravaEventUrl: bodyStravaEventUrl,
      stravaUrl: bodyStravaUrlLegacy,
      stravaText,
      webUrl,
      registrationRequired: bodyRegistrationRequired,
      registrationUrl: bodyRegistrationUrl,
      webText,
      igPostText,
      igPostGraphic,
      routeId,
      workoutId,
      plannedWorkoutId,
      newRoute,
      /** Direct prod run_clubs.id (e.g. Company build-instance) */
      runClubId: bodyRunClubId,
      /** Link instance to run_series (e.g. Company build-instance) */
      runSeriesId: bodyRunSeriesId,
      published: bodyPublished,
      cityRunType: bodyCityRunType,
      runBrandId: bodyRunBrandId,
      runStoreId: bodyRunStoreId,
      raceRegistryId: bodyRaceRegistryId,
      specialEventId: bodySpecialEventId,
      partnerExtras: bodyPartnerExtras,
    } = body;

    const staffGeneratedId =
      (typeof bodyStaffGeneratedId === "string" ? bodyStaffGeneratedId.trim() : "") ||
      runManageStaffId ||
      null;
    const athleteGeneratedId =
      (typeof bodyAthleteGeneratedId === "string" ? bodyAthleteGeneratedId.trim() : "") ||
      runManageAthleteId ||
      null;

    const stravaEventUrl =
      bodyStravaEventUrl !== undefined && bodyStravaEventUrl !== null
        ? String(bodyStravaEventUrl).trim() || null
        : bodyStravaUrlLegacy !== undefined && bodyStravaUrlLegacy !== null
          ? String(bodyStravaUrlLegacy).trim() || null
          : null;

    const bodyCompanyRaceId =
      typeof (body as { companyRaceId?: unknown }).companyRaceId === "string"
        ? (body as { companyRaceId: string }).companyRaceId.trim()
        : "";
    let resolvedRaceRegistryId =
      bodyRaceRegistryId === null || bodyRaceRegistryId === ""
        ? null
        : typeof bodyRaceRegistryId === "string"
          ? bodyRaceRegistryId.trim() || null
          : null;
    if (!resolvedRaceRegistryId && bodyCompanyRaceId) {
      const reg = await resolveActiveRaceByCompanyRaceId(bodyCompanyRaceId);
      if (reg) resolvedRaceRegistryId = reg.id;
    }

    const hadExplicitCity = !!(
      citySlug?.trim() ||
      cityName?.trim() ||
      meetUpCity?.trim() ||
      meetUpStreetAddress?.trim()
    );

    let resolvedRouteId: string | null = null;
    if (newRoute && typeof newRoute === "object" && typeof (newRoute as { name?: string }).name === "string") {
      const nr = newRoute as {
        name: string;
        stravaUrl?: string;
        distanceMiles?: number | string;
        stravaMapUrl?: string;
        mapImageUrl?: string;
        routePhotos?: unknown[];
        routeNeighborhood?: string;
        runType?: string;
        citySlug?: string;
      };
      if (!nr.name?.trim()) {
        return NextResponse.json(
          { success: false, error: "newRoute.name is required when newRoute is provided" },
          { status: 400 }
        );
      }
      if (!athleteGeneratedId) {
        return NextResponse.json(
          { success: false, error: "athleteGeneratedId is required to create newRoute" },
          { status: 400 }
        );
      }
      if (routeId?.trim()) {
        return NextResponse.json(
          { success: false, error: "Provide only one of newRoute or routeId" },
          { status: 400 }
        );
      }
      const created = await prisma.routes.create({
        data: {
          name: nr.name.trim(),
          stravaUrl: nr.stravaUrl?.trim() || null,
          distanceMiles:
            nr.distanceMiles != null && nr.distanceMiles !== ""
              ? parseFloat(String(nr.distanceMiles))
              : null,
          stravaMapUrl: nr.stravaMapUrl?.trim() || null,
          mapImageUrl: nr.mapImageUrl?.trim() || null,
          routePhotos:
            Array.isArray(nr.routePhotos) && nr.routePhotos.length > 0
              ? (nr.routePhotos as Prisma.InputJsonValue)
              : Prisma.JsonNull,
          routeNeighborhood: nr.routeNeighborhood?.trim() || null,
          runType: nr.runType?.trim() || null,
          citySlug: nr.citySlug?.trim() || null,
          createdByAthleteId: athleteGeneratedId.trim(),
          updatedAt: new Date(),
        },
      });
      resolvedRouteId = created.id;
    } else if (routeId?.trim()) {
      const r = await prisma.routes.findUnique({ where: { id: routeId.trim() } });
      if (!r) {
        return NextResponse.json({ success: false, error: "routeId not found" }, { status: 404 });
      }
      resolvedRouteId = r.id;
    }

    let resolvedWorkoutId: string | null = null;
    if (workoutId?.trim()) {
      const w = await prisma.workouts.findUnique({ where: { id: workoutId.trim() } });
      if (!w) {
        return NextResponse.json({ success: false, error: "workoutId not found" }, { status: 404 });
      }
      resolvedWorkoutId = w.id;
    }

    let resolvedPlannedWorkoutId: string | null = plannedWorkoutId?.trim() || null;
    if (!resolvedPlannedWorkoutId && resolvedWorkoutId && athleteGeneratedId?.trim()) {
      const target = await resolveWorkoutTargetForAthlete(
        resolvedWorkoutId,
        athleteGeneratedId.trim()
      );
      if (target?.kind === "planned") {
        resolvedPlannedWorkoutId = target.plannedWorkoutId;
      }
    }

    let routeCityFallback: string | null = null;
    if (resolvedRouteId) {
      const rc = await prisma.routes.findUnique({
        where: { id: resolvedRouteId },
        select: { citySlug: true },
      });
      routeCityFallback = rc?.citySlug?.trim() || null;
    }

    if (
      !citySlug?.trim() &&
      !cityName?.trim() &&
      !meetUpCity?.trim() &&
      !meetUpStreetAddress?.trim() &&
      !routeCityFallback
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "citySlug, cityName, meetUpCity, meetUpStreetAddress, or a route with citySlug is required to determine city",
        },
        { status: 400 }
      );
    }

    if (!title || !title.trim()) {
      return NextResponse.json(
        { success: false, error: "title is required" },
        { status: 400 }
      );
    }

    if (!date) {
      return NextResponse.json(
        { success: false, error: "date is required" },
        { status: 400 }
      );
    }

    if (!meetUpPoint || !meetUpPoint.trim()) {
      return NextResponse.json(
        { success: false, error: "meetUpPoint is required" },
        { status: 400 }
      );
    }

    // Either staffGeneratedId (GoFastCompany) or athleteGeneratedId (user) must be provided
    if (!staffGeneratedId && !athleteGeneratedId) {
      return NextResponse.json(
        { success: false, error: "Either staffGeneratedId or athleteGeneratedId is required" },
        { status: 400 }
      );
    }

    // If athleteGeneratedId is provided, verify athlete exists
    if (athleteGeneratedId) {
      const athlete = await prisma.athlete.findUnique({
        where: { id: athleteGeneratedId },
      });

      if (!athlete) {
        return NextResponse.json(
          { success: false, error: "Athlete not found" },
          { status: 404 }
        );
      }
    }

    // Generate city slug from various inputs
    let finalCitySlug: string;

    if (citySlug?.trim()) {
      // Use provided slug (normalize it)
      finalCitySlug = slugifyCity(citySlug);
    } else if (routeCityFallback && !hadExplicitCity) {
      finalCitySlug = slugifyCity(routeCityFallback);
    } else {
      // Extract city name from various sources
      let cityNameToUse: string | null = null;
      
      if (cityName) {
        cityNameToUse = cityName.trim();
      } else if (meetUpCity) {
        cityNameToUse = meetUpCity.trim();
      } else if (meetUpStreetAddress) {
        const addressParts = meetUpStreetAddress.split(",").map((p: string) => p.trim());
        if (addressParts.length >= 2) cityNameToUse = addressParts[1];
        else if (addressParts.length === 1) cityNameToUse = addressParts[0];
      }
      
      if (!cityNameToUse) {
        return NextResponse.json(
          { success: false, error: "Could not determine city from provided data" },
          { status: 400 }
        );
      }
      
      // Generate slug from city name
      finalCitySlug = normalizeCitySlug(cityNameToUse, meetUpState || state || null);
    }
    
    if (!finalCitySlug) {
      return NextResponse.json(
        { success: false, error: "Invalid city slug" },
        { status: 400 }
      );
    }

    // If runCrewId is set, verify crew exists
    if (runCrewId) {
      const crew = await prisma.run_crews.findUnique({
        where: { id: runCrewId },
      });

      if (!crew) {
        return NextResponse.json(
          { success: false, error: "Run crew not found" },
          { status: 404 }
        );
      }
    }

    const resolvedSpecialEventId =
      bodySpecialEventId === null || bodySpecialEventId === ""
        ? null
        : typeof bodySpecialEventId === "string"
          ? bodySpecialEventId.trim() || null
          : null;

    let effectiveSpecialEventId = resolvedSpecialEventId;
    if (bodyCityRunType === "SPECIAL") {
      if (!effectiveSpecialEventId) {
        const runTitle =
          typeof body.title === "string" && body.title.trim()
            ? body.title.trim().slice(0, 200)
            : "Special event run";
        const desc =
          typeof body.description === "string" && body.description.trim()
            ? body.description.trim()
            : null;
        const parent = await prisma.special_events.create({
          data: {
            id: generateId(),
            name: runTitle,
            title: runTitle,
            description: desc,
            eventDate: null,
            url: null,
            brandId: null,
            partnerExtras: Prisma.JsonNull,
            staffGeneratedId: runManageStaffId ?? staffHeader ?? null,
            updatedAt: new Date(),
          },
          select: { id: true },
        });
        effectiveSpecialEventId = parent.id;
      } else {
        const parent = await prisma.special_events.findUnique({
          where: { id: effectiveSpecialEventId },
          select: { id: true },
        });
        if (!parent) {
          return NextResponse.json(
            { success: false, error: "Special event not found" },
            { status: 400 }
          );
        }
      }
    }

    const calendarDateKey = calendarDateKeyFromDateInput(String(date));
    if (!calendarDateKey) {
      return NextResponse.json(
        { success: false, error: "Invalid date" },
        { status: 400, headers: corsHeaders }
      );
    }
    const statedTimezone =
      typeof timezone === "string" && timezone.trim() ? timezone.trim() : null;
    const runDateObj = cityRunStorageDateFromCalendarKey(
      calendarDateKey,
      statedTimezone ?? "America/New_York"
    );

    // If runClub object is provided, ensure RunClub exists in DB (dual save)
    // GoFastCompany sends full RunClub object when admin selects from dropdown
    // Smart: Check if exists first, only save if needed
    let finalRunClubId: string | null = null;
    if (runClub) {
      // Use full RunClub object (preferred - has id, name, logoUrl, city)
      const clubSlug = runClub.slug || runClubSlug?.trim() || null;
      
      if (clubSlug) {
        // Save RunClub data directly from provided object (checks if exists first)
        // Uses acqRunClubId and full object from GoFastCompany
        // If already exists, skips save (smart - avoids unnecessary DB writes)
        // Normalize so we never persist "D.C." in websiteUrl, Instagram in stravaUrl, or ?hl=en in instagramUrl
        const websiteUrl = normalizeWebsiteUrl(runClub.websiteUrl, runClub.url);
        const stravaUrl = normalizeStravaUrl(runClub.stravaUrl, runClub.stravaClubUrl);
        const instagramUrl = normalizeInstagramUrl(runClub.instagramUrl || runClub.instagramHandle || null);
        const savedRunClub = await saveRunClub({
          slug: clubSlug,
          name: runClub.name,
          logoUrl: runClub.logoUrl || runClub.logo || null,
          city: runClub.city || null,
          description: runClub.description || null,
          websiteUrl,
          instagramUrl,
          stravaUrl,
        }).catch((error) => {
          console.warn(`Failed to save RunClub during run creation:`, error);
          return null;
        });
        
        // Get the ID from saved run club (Prisma-generated UUID)
        if (savedRunClub) {
          finalRunClubId = savedRunClub.id;
        }
      }
    } else if (runClubSlug) {
      // Fallback: if only slug provided (backward compatibility)
      // Look up run club by slug to get ID
      const { prisma } = await import('@/lib/prisma');
      const existingRunClub = await prisma.run_clubs.findUnique({
        where: { slug: runClubSlug.trim() },
        select: { id: true },
      });
      if (existingRunClub) {
        finalRunClubId = existingRunClub.id;
      }
      // If not found, will be null - runClub data will be hydrated on display if missing
    } else if (bodyRunClubId && String(bodyRunClubId).trim()) {
      const id = String(bodyRunClubId).trim();
      const existingById = await prisma.run_clubs.findUnique({
        where: { id },
        select: { id: true },
      });
      if (existingById) {
        finalRunClubId = existingById.id;
      }
    }

    let resolvedRunSeriesId: string | null = null;
    if (bodyRunSeriesId && String(bodyRunSeriesId).trim()) {
      const seriesId = String(bodyRunSeriesId).trim();
      const rs = await prisma.run_series.findUnique({
        where: { id: seriesId },
        select: { id: true, runClubId: true },
      });
      if (!rs) {
        return NextResponse.json(
          { success: false, error: 'runSeriesId not found' },
          { status: 404, headers: corsHeaders }
        );
      }
      if (finalRunClubId && rs.runClubId && rs.runClubId !== finalRunClubId) {
        return NextResponse.json(
          { success: false, error: 'runSeriesId does not belong to the selected run club' },
          { status: 400, headers: corsHeaders }
        );
      }
      if (!finalRunClubId && rs.runClubId) {
        finalRunClubId = rs.runClubId;
      }
      resolvedRunSeriesId = rs.id;
    }

    // Per-club duplicate check (same club + same title+date or same webUrl)
    if (finalRunClubId) {
      const existing = await findExistingRun(prisma, {
        runClubId: finalRunClubId,
        title: title.trim(),
        startDate: runDateObj,
        webUrl: webUrl?.trim() || null,
      });
      if (existing) {
        const response = NextResponse.json(
          {
            success: false,
            duplicate: true,
            error: "A run for this club with the same title and date (or same source URL) already exists.",
            existingRunId: existing.id,
            existingRun: { id: existing.id, title: existing.title, date: existing.date },
          },
          { status: 409 }
        );
        Object.entries(corsHeaders).forEach(([key, value]) => {
          response.headers.set(key, value);
        });
        return response;
      }
    }

    // Short public slug: prefer run club slug + date (not full instance title).
    let resolvedClubSlug: string | null =
      (runClub?.slug && String(runClub.slug).trim()) ||
      (runClubSlug && String(runClubSlug).trim()) ||
      null;
    if (!resolvedClubSlug && finalRunClubId) {
      const clubRow = await prisma.run_clubs.findUnique({
        where: { id: finalRunClubId },
        select: { slug: true },
      });
      resolvedClubSlug = clubRow?.slug?.trim() || null;
    }

    let runSlug: string | null = null;
    try {
      runSlug = await generateUniqueCityRunSlug(title, {
        date: calendarDateKey,
        clubSlug: resolvedClubSlug,
      });
    } catch (error) {
      console.warn('Failed to generate slug for CityRun:', error);
      // Continue without slug - can be generated later
    }

    const isAthleteJoinMyWorkoutShare =
      !!resolvedPlannedWorkoutId &&
      !!athleteGeneratedId?.trim() &&
      !finalRunClubId &&
      !runCrewId?.trim();

    const published =
      bodyPublished === true ||
      (isAthleteJoinMyWorkoutShare && bodyPublished !== false);

    const createData: Record<string, unknown> = {
      id: generateId(),
      citySlug: finalCitySlug,
      regionSlug: inferRegionSlugFromCitySlug(finalCitySlug),
      slug: runSlug, // URL-friendly slug for better shareability
      runCrewId: runCrewId?.trim() || null,
      runClubId: finalRunClubId, // ✅ Use FK instead of runClubSlug
      runSeriesId: resolvedRunSeriesId,
      staffGeneratedId: staffGeneratedId?.trim() || null,
      athleteGeneratedId: athleteGeneratedId?.trim() || null,
      title: title.trim(),
      workflowStatus: isAthleteJoinMyWorkoutShare ? 'APPROVED' : 'DEVELOP',
      published,
      dayOfWeek: toCanonicalDayOfWeek(dayOfWeek) ?? (dayOfWeek?.trim() || null) as string | null,
      calendarDateKey,
      date: runDateObj,
      startTimeHour: startTimeHour ? parseInt(startTimeHour) : null,
      startTimeMinute: startTimeMinute ? parseInt(startTimeMinute) : null,
      startTimePeriod: startTimePeriod?.trim() || null,
      timezone: timezone?.trim() || null,
      meetUpPoint: meetUpPoint.trim(),
      meetUpStreetAddress: meetUpStreetAddress?.trim() || null,
      meetUpCity: meetUpCity?.trim() || null,
      meetUpState: meetUpState?.trim() || null,
      meetUpZip: meetUpZip?.trim() || null,
      routeNeighborhood: routeNeighborhood?.trim() || null,
      runType: runType?.trim() || null,
      workoutDescription: workoutDescription?.trim() || null,
      directionsText: directionsText?.trim() || null,
      meetUpPlaceId: meetUpPlaceId?.trim() || null,
      meetUpLat: meetUpLat ? parseFloat(meetUpLat) : null,
      meetUpLng: meetUpLng ? parseFloat(meetUpLng) : null,
      endPoint: endPoint?.trim() || null,
      endStreetAddress: endStreetAddress?.trim() || null,
      endCity: endCity?.trim() || null,
      endState: endState?.trim() || null,
      totalMiles: parseRunTotalMiles(totalMiles),
      pace: pace?.trim() || null,
      stravaMapUrl: stravaMapUrl?.trim() || null,
      description: description?.trim() || null,
      postRunActivity: postRunActivity?.trim() || null,
      routePhotos: Array.isArray(routePhotos) && routePhotos.length > 0 ? routePhotos : Prisma.JsonNull,
      mapImageUrl: mapImageUrl?.trim() || null,
      staffNotes: staffNotes?.trim() || null,
      stravaEventUrl,
      stravaText: stravaText?.trim() || null,
      webUrl: webUrl?.trim() || null,
      registrationRequired: registrationRequiredFromBody(bodyRegistrationRequired) ?? null,
      registrationUrl: normalizeRegistrationUrl(bodyRegistrationUrl),
      webText: webText?.trim() || null,
      igPostText: igPostText?.trim() || null,
      igPostGraphic: igPostGraphic?.trim() || null,
      routeId: resolvedRouteId,
      workoutId: isAthleteJoinMyWorkoutShare ? null : resolvedWorkoutId,
      ...runBrandStampFieldsFromBody({
        runBrandId: bodyRunBrandId,
        runBrandName: (body as Record<string, unknown>).runBrandName,
        runBrandLogoUrl: (body as Record<string, unknown>).runBrandLogoUrl,
        runBrandWebsiteUrl: (body as Record<string, unknown>).runBrandWebsiteUrl,
        runBrandInstagramHandle: (body as Record<string, unknown>).runBrandInstagramHandle,
        runBrandLabel: (body as Record<string, unknown>).runBrandLabel,
        runBrandPick: (body as Record<string, unknown>).runBrandPick,
      }),
      runStoreId:
        bodyRunStoreId === null || bodyRunStoreId === ""
          ? null
          : typeof bodyRunStoreId === "string"
            ? bodyRunStoreId.trim() || null
            : null,
      raceRegistryId: resolvedRaceRegistryId,
      specialEventId: effectiveSpecialEventId,
      partnerExtras: (() => {
        const extras = partnerExtrasForWrite(bodyPartnerExtras);
        return extras ? extras : Prisma.JsonNull;
      })(),
      cityRunType: cityRunTypeForWrite(bodyCityRunType, {
        runClubId: finalRunClubId,
        runCrewId: runCrewId?.trim() || null,
        athleteGeneratedId: athleteGeneratedId?.trim() || null,
        raceRegistryId: resolvedRaceRegistryId,
        runStoreId:
          typeof bodyRunStoreId === "string" ? bodyRunStoreId.trim() || null : null,
        specialEventId: effectiveSpecialEventId,
      }),
      updatedAt: new Date(),
    };

    if (resolvedRouteId) {
      const routeRow = await prisma.routes.findUnique({ where: { id: resolvedRouteId } });
      if (routeRow) {
        if (createData.totalMiles == null && routeRow.distanceMiles != null) {
          createData.totalMiles = routeRow.distanceMiles;
        }
        if (!createData.stravaMapUrl && routeRow.stravaMapUrl) {
          createData.stravaMapUrl = routeRow.stravaMapUrl;
        }
        if (!createData.mapImageUrl && routeRow.mapImageUrl) {
          createData.mapImageUrl = routeRow.mapImageUrl;
        }
        const noPhotos =
          !createData.routePhotos ||
          createData.routePhotos === Prisma.JsonNull ||
          (Array.isArray(createData.routePhotos) && createData.routePhotos.length === 0);
        if (noPhotos && routeRow.routePhotos) {
          createData.routePhotos = routeRow.routePhotos;
        }
        if (!createData.routeNeighborhood && routeRow.routeNeighborhood) {
          createData.routeNeighborhood = routeRow.routeNeighborhood;
        }
        if (!createData.runType && routeRow.runType) {
          createData.runType = routeRow.runType;
        }
      }
    }

    try {
      stampCityRunStartsAtOnCreateData(createData);
    } catch (stampErr) {
      if (stampErr instanceof CityRunTimezoneRequiredError) {
        return NextResponse.json(
          { success: false, error: stampErr.message },
          { status: 400 },
        );
      }
      throw stampErr;
    }
    delete createData.calendarDateKey;

    // Create the run
    let run;
    try {
      run = await prisma.city_runs.create({
        data: createData as Parameters<typeof prisma.city_runs.create>[0]['data'],
        include: {
          run_crews: true,
          Athlete: true,
        },
      });
    } catch (error: any) {
      if (!isMissingCityRunsColumn(error)) throw error;
      console.warn('[POST /api/runs/create] city_runs column missing; retrying with supported fields');
      for (const field of UNSUPPORTED_CITY_RUN_FIELDS) {
        delete createData[field];
      }
      run = await prisma.city_runs.create({
        data: createData as Parameters<typeof prisma.city_runs.create>[0]['data'],
        include: {
          run_crews: true,
          Athlete: true,
        },
      });
    }

    const associatedRunClubId = associatedRunClubIdFromBody(body as Record<string, unknown>);
    if (associatedRunClubId !== undefined) {
      await syncCityRunClubAssociation({
        cityRunId: run.id,
        associatedRunClubId,
        athleteGeneratedId: run.athleteGeneratedId,
        runClubId: run.runClubId,
      });
    }

    if (isAthleteJoinMyWorkoutShare && resolvedPlannedWorkoutId && athleteGeneratedId?.trim()) {
      const stamp = await stampPlannedWorkoutCityRun(
        resolvedPlannedWorkoutId,
        athleteGeneratedId.trim(),
        run.id
      );
      if (!stamp.ok) {
        return NextResponse.json({ success: false, error: stamp.message }, { status: 400 });
      }
      await autoRsvpHostRole(run.id, athleteGeneratedId.trim());
    }

    const response = NextResponse.json({
      success: true,
      run,
      cityRunId: run.id,
    }, { status: 200 });
    
    // Add CORS headers
    Object.entries(corsHeaders).forEach(([key, value]) => {
      response.headers.set(key, value);
    });
    
    return response;
  } catch (error: any) {
    console.error("❌ RUNS CREATE: Error:", error);
    console.error("❌ RUNS CREATE: Error details:", error?.message, error?.code, error?.stack);
    
    const errorResponse = NextResponse.json(
      {
        success: false,
        error: "Failed to create CityRun",
        details: error?.message || "Unknown error",
      },
      { status: 500 }
    );
    
    // Add CORS headers even on error
    Object.entries(corsHeaders).forEach(([key, value]) => {
      errorResponse.headers.set(key, value);
    });
    
    return errorResponse;
  }
}

