import { Prisma, RaceCourseLegSport } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { publishedRaceWhere } from "@/lib/gofast-publishing";

export type ProdCourseSegmentInput = {
  id?: string | null;
  order: number;
  name: string;
  mileMarker: string | null;
  description: string | null;
  guideLandmarks: string | null;
  guideExperience: string | null;
  guideWater: string | null;
  guideFuel: string | null;
  guideElevation: string | null;
  runTip: string | null;
};

const courseInclude = {
  segments: { orderBy: { order: "asc" as const } },
  legs: { orderBy: { legOrder: "asc" as const } },
  registries: {
    where: publishedRaceWhere(),
    select: {
      id: true,
      name: true,
      slug: true,
      raceDate: true,
      distanceLabel: true,
      logoUrl: true,
      city: true,
      state: true,
    },
    orderBy: { raceDate: "asc" as const },
  },
} as const;

export type ProdCourseGraph = NonNullable<
  Awaited<ReturnType<typeof prisma.race_courses.findFirst<{ include: typeof courseInclude }>>>
>;

function trimOrNull(v: unknown): string | null {
  if (v == null || v === "") return null;
  const s = String(v).trim();
  return s || null;
}

function httpUrlOrNull(v: unknown): string | null {
  const s = trimOrNull(v);
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return s;
  } catch {
    return null;
  }
}

function numOrNull(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function intOrNull(v: unknown): number | null {
  const n = numOrNull(v);
  if (n == null) return null;
  return Math.round(n);
}

function jsonFieldInput(v: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull {
  if (v == null || v === "") return Prisma.DbNull;
  if (typeof v === "object" && !Array.isArray(v)) return v as Prisma.InputJsonValue;
  if (typeof v === "string") {
    try {
      const parsed = JSON.parse(v) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Prisma.InputJsonValue;
      }
    } catch {
      return Prisma.DbNull;
    }
  }
  return Prisma.DbNull;
}

export function parseCourseLegSport(v: unknown): RaceCourseLegSport {
  const s = typeof v === "string" ? v.trim().toUpperCase() : "RUN";
  if (s === "SWIM") return RaceCourseLegSport.SWIM;
  if (s === "BIKE") return RaceCourseLegSport.BIKE;
  return RaceCourseLegSport.RUN;
}

export function courseScalarsFromPayload(coursePayload: Record<string, unknown>, courseName: string) {
  const mapUrl =
    trimOrNull(coursePayload.mapUrl) || trimOrNull(coursePayload.courseMapUrl);
  return {
    name: courseName,
    slug: trimOrNull(coursePayload.slug),
    distanceLabel: trimOrNull(coursePayload.distanceLabel),
    distanceMeters: intOrNull(coursePayload.distanceMeters),
    description: trimOrNull(coursePayload.description),
    mapUrl,
    courseMapUrl: mapUrl,
    courseUrl: httpUrlOrNull(coursePayload.courseUrl),
    stravaUrl: httpUrlOrNull(coursePayload.stravaUrl),
    videoUrl: httpUrlOrNull(coursePayload.videoUrl),
    gpxUrl: trimOrNull(coursePayload.gpxUrl),
    courseSegments: trimOrNull(coursePayload.courseSegments),
    rawPasteFromCourse: trimOrNull(coursePayload.rawPasteFromCourse),
    startName: trimOrNull(coursePayload.startName),
    startPlaceId: trimOrNull(coursePayload.startPlaceId),
    startAddress: trimOrNull(coursePayload.startAddress),
    startStreetAddress: trimOrNull(coursePayload.startStreetAddress),
    startCity: trimOrNull(coursePayload.startCity),
    startState: trimOrNull(coursePayload.startState),
    startRegion: trimOrNull(coursePayload.startRegion),
    startPostalCode: trimOrNull(coursePayload.startPostalCode),
    startCountryCode: trimOrNull(coursePayload.startCountryCode),
    startCountryName: trimOrNull(coursePayload.startCountryName),
    startLat: numOrNull(coursePayload.startLat),
    startLng: numOrNull(coursePayload.startLng),
    finishName: trimOrNull(coursePayload.finishName),
    finishPlaceId: trimOrNull(coursePayload.finishPlaceId),
    finishAddress: trimOrNull(coursePayload.finishAddress),
    finishStreetAddress: trimOrNull(coursePayload.finishStreetAddress),
    finishCity: trimOrNull(coursePayload.finishCity),
    finishState: trimOrNull(coursePayload.finishState),
    finishRegion: trimOrNull(coursePayload.finishRegion),
    finishPostalCode: trimOrNull(coursePayload.finishPostalCode),
    finishCountryCode: trimOrNull(coursePayload.finishCountryCode),
    finishCountryName: trimOrNull(coursePayload.finishCountryName),
    finishLat: numOrNull(coursePayload.finishLat),
    finishLng: numOrNull(coursePayload.finishLng),
    isLoop:
      coursePayload.isLoop === true
        ? true
        : coursePayload.isLoop === false
          ? false
          : null,
    stravaMapImageUrl: httpUrlOrNull(coursePayload.stravaMapImageUrl),
    elevationGainFt: intOrNull(coursePayload.elevationGainFt),
    elevationLossFt: intOrNull(coursePayload.elevationLossFt),
    waterStations: jsonFieldInput(coursePayload.waterStations),
    spectatorZones: jsonFieldInput(coursePayload.spectatorZones),
  };
}

function coursePointLabel(
  course: { startName?: string | null; startCity?: string | null; finishName?: string | null; finishCity?: string | null },
  kind: "start" | "finish",
): string | null {
  const name = kind === "start" ? course.startName : course.finishName;
  const city = kind === "start" ? course.startCity : course.finishCity;
  if (name?.trim()) return name.trim();
  if (city?.trim()) return city.trim();
  return null;
}

export function parseProdCourseSegments(segments: unknown): ProdCourseSegmentInput[] {
  if (!Array.isArray(segments)) return [];
  const out: ProdCourseSegmentInput[] = [];
  for (let i = 0; i < segments.length; i++) {
    const item = segments[i];
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const name =
      typeof o.name === "string" ? o.name.trim() : String(o.name ?? "").trim();
    if (!name) continue;
    const orderRaw = o.order;
    const order =
      typeof orderRaw === "number" && Number.isFinite(orderRaw)
        ? Math.round(orderRaw)
        : i;
    out.push({
      id: typeof o.id === "string" && o.id.trim() ? o.id.trim() : null,
      order,
      name,
      mileMarker: trimOrNull(o.mileMarker),
      description: trimOrNull(o.description),
      guideLandmarks: trimOrNull(o.guideLandmarks),
      guideExperience: trimOrNull(o.guideExperience),
      guideWater: trimOrNull(o.guideWater),
      guideFuel: trimOrNull(o.guideFuel),
      guideElevation: trimOrNull(o.guideElevation),
      runTip: trimOrNull(o.runTip),
    });
  }
  out.sort((a, b) => a.order - b.order);
  return out.map((row, i) => ({ ...row, order: i }));
}

async function stampRegistryCourseSnaps(params: {
  raceRegistryId: string;
  courseId: string;
  slug: string | null;
  mapUrl: string | null;
  startLineLabel: string | null;
  finishLineLabel: string | null;
  isLoop: boolean | null;
}) {
  await prisma.race_registry.update({
    where: { id: params.raceRegistryId },
    data: {
      courseId: params.courseId,
      courseSlug: params.slug,
      courseMapUrl: params.mapUrl,
      startLineLabel: params.startLineLabel,
      finishLineLabel: params.finishLineLabel,
      isLoop: params.isLoop,
    },
  });
}

async function replaceRegistryCompatSegments(
  raceRegistryId: string,
  rows: ProdCourseSegmentInput[],
) {
  await prisma.$transaction(async (tx) => {
    await tx.race_registry_course_segments.deleteMany({
      where: { raceRegistryId },
    });
    for (const row of rows) {
      await tx.race_registry_course_segments.create({
        data: {
          raceRegistryId,
          sourceSegmentId: row.id,
          order: row.order,
          name: row.name,
          mileMarker: row.mileMarker,
          description: row.description,
          runTip: row.runTip,
          guideLandmarks: row.guideLandmarks,
          guideWater: row.guideWater,
          guideElevation: row.guideElevation,
          guideExperience: row.guideExperience,
          guideFuel: row.guideFuel,
        },
      });
    }
  });
}

export async function loadProdCourseGraphById(courseId: string) {
  return prisma.race_courses.findUnique({
    where: { id: courseId },
    include: courseInclude,
  });
}

export async function loadProdCourseGraphBySlug(slug: string) {
  return prisma.race_courses.findFirst({
    where: { slug: { equals: slug, mode: "insensitive" } },
    include: courseInclude,
  });
}

export async function loadProdCourseGraphForRegistry(raceRegistryId: string) {
  const race = await prisma.race_registry.findUnique({
    where: { id: raceRegistryId },
    select: { courseId: true, courseSlug: true, slug: true },
  });
  if (!race) return null;
  if (race.courseId) {
    const byId = await loadProdCourseGraphById(race.courseId);
    if (byId) return byId;
  }
  const slug = race.courseSlug?.trim() || race.slug?.trim();
  if (!slug) return null;
  return loadProdCourseGraphBySlug(slug);
}

export function serializePublicProdCourse(course: ProdCourseGraph) {
  const courseMapResolved = course.mapUrl ?? course.courseMapUrl;
  return {
    id: course.id,
    slug: course.slug,
    name: course.name,
    distanceLabel: course.distanceLabel,
    distanceMeters: course.distanceMeters,
    startPlaceId: course.startPlaceId,
    startName: course.startName,
    startAddress: course.startAddress,
    startLat: course.startLat,
    startLng: course.startLng,
    finishPlaceId: course.finishPlaceId,
    finishName: course.finishName,
    finishAddress: course.finishAddress,
    finishLat: course.finishLat,
    finishLng: course.finishLng,
    isLoop: course.isLoop,
    elevationGainFt: course.elevationGainFt,
    elevationLossFt: course.elevationLossFt,
    waterStations: course.waterStations,
    spectatorZones: course.spectatorZones,
    stravaMapImageUrl: course.stravaMapImageUrl,
    description: course.description,
    courseMapUrl: courseMapResolved,
    courseUrl: course.courseUrl,
    stravaUrl: course.stravaUrl,
    videoUrl: course.videoUrl,
    courseSegments: course.courseSegments,
    segments: course.segments,
    gpxUrl: course.gpxUrl,
    mapUrl: course.mapUrl,
    city: null,
    races: course.registries.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      raceDate: r.raceDate,
      distanceLabelSnap: r.distanceLabel,
      raceLogo: r.logoUrl,
      raceDisplayPhoto: null,
      locationCity: r.city,
      state: r.state,
    })),
  };
}

export async function upsertProdCourseGraph(params: {
  raceRegistryId: string;
  courseId: string;
  courseName: string;
  sport?: unknown;
  transitionLabel?: unknown;
  notes?: unknown;
  course: Record<string, unknown>;
  segments?: unknown;
}): Promise<ProdCourseGraph> {
  const scalars = courseScalarsFromPayload(params.course, params.courseName);
  const sport = parseCourseLegSport(params.sport);
  const transitionLabel = trimOrNull(params.transitionLabel);
  const notes = trimOrNull(params.notes);
  const segmentRows =
    params.segments === undefined ? null : parseProdCourseSegments(params.segments);

  const existing = await prisma.race_courses.findUnique({
    where: { id: params.courseId },
    select: { id: true },
  });

  if (existing) {
    await prisma.race_courses.update({
      where: { id: params.courseId },
      data: scalars,
    });
  } else {
    await prisma.race_courses.create({
      data: { id: params.courseId, ...scalars },
    });
  }

  await prisma.race_course_legs.upsert({
    where: {
      raceRegistryId_sport: {
        raceRegistryId: params.raceRegistryId,
        sport,
      },
    },
    create: {
      raceRegistryId: params.raceRegistryId,
      courseId: params.courseId,
      sport,
      legOrder: 0,
      transitionLabel,
      notes,
    },
    update: {
      courseId: params.courseId,
      transitionLabel,
      notes,
    },
  });

  await stampRegistryCourseSnaps({
    raceRegistryId: params.raceRegistryId,
    courseId: params.courseId,
    slug: scalars.slug,
    mapUrl: scalars.mapUrl,
    startLineLabel: coursePointLabel(scalars, "start"),
    finishLineLabel: coursePointLabel(scalars, "finish"),
    isLoop: scalars.isLoop,
  });

  if (segmentRows) {
    await replaceProdCourseSegments({
      courseId: params.courseId,
      raceRegistryId: params.raceRegistryId,
      segments: segmentRows,
    });
  }

  const loaded = await loadProdCourseGraphById(params.courseId);
  if (!loaded) {
    throw new Error("Course upsert did not persist");
  }
  return loaded;
}

export async function replaceProdCourseSegments(params: {
  courseId: string;
  raceRegistryId: string;
  segments: ProdCourseSegmentInput[];
}): Promise<ProdCourseSegmentInput[]> {
  const rows = params.segments.map((row, i) => ({ ...row, order: i }));
  await prisma.$transaction(async (tx) => {
    await tx.race_course_segments.deleteMany({ where: { courseId: params.courseId } });
    for (const row of rows) {
      await tx.race_course_segments.create({
        data: {
          id: row.id || undefined,
          courseId: params.courseId,
          order: row.order,
          name: row.name,
          mileMarker: row.mileMarker,
          description: row.description,
          guideLandmarks: row.guideLandmarks,
          guideExperience: row.guideExperience,
          guideWater: row.guideWater,
          guideFuel: row.guideFuel,
          guideElevation: row.guideElevation,
          runTip: row.runTip,
        },
      });
    }
  });
  await replaceRegistryCompatSegments(params.raceRegistryId, rows);
  return rows;
}
