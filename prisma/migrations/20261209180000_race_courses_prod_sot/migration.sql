-- Prod SOT course graph (same-id with Race Manage racem_race_courses).

CREATE TYPE "RaceCourseLegSport" AS ENUM ('RUN', 'SWIM', 'BIKE');

CREATE TABLE "race_courses" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "distanceLabel" TEXT,
    "distanceMeters" INTEGER,
    "startPlaceId" TEXT,
    "startName" TEXT,
    "startAddress" TEXT,
    "startStreetAddress" TEXT,
    "startCity" TEXT,
    "startState" TEXT,
    "startRegion" TEXT,
    "startPostalCode" TEXT,
    "startCountryCode" TEXT,
    "startCountryName" TEXT,
    "startLat" DOUBLE PRECISION,
    "startLng" DOUBLE PRECISION,
    "finishPlaceId" TEXT,
    "finishName" TEXT,
    "finishAddress" TEXT,
    "finishStreetAddress" TEXT,
    "finishCity" TEXT,
    "finishState" TEXT,
    "finishRegion" TEXT,
    "finishPostalCode" TEXT,
    "finishCountryCode" TEXT,
    "finishCountryName" TEXT,
    "finishLat" DOUBLE PRECISION,
    "finishLng" DOUBLE PRECISION,
    "isLoop" BOOLEAN,
    "stravaMapImageUrl" TEXT,
    "elevationGainFt" INTEGER,
    "elevationLossFt" INTEGER,
    "waterStations" JSONB,
    "spectatorZones" JSONB,
    "description" TEXT,
    "mapUrl" TEXT,
    "courseMapUrl" TEXT,
    "courseUrl" TEXT,
    "stravaUrl" TEXT,
    "videoUrl" TEXT,
    "slug" TEXT,
    "courseSegments" TEXT,
    "gpxUrl" TEXT,
    "rawPasteFromCourse" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "race_courses_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "race_courses_slug_key" ON "race_courses"("slug");

CREATE TABLE "race_course_legs" (
    "id" TEXT NOT NULL,
    "raceRegistryId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "sport" "RaceCourseLegSport" NOT NULL,
    "legOrder" INTEGER NOT NULL DEFAULT 0,
    "transitionLabel" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "race_course_legs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "race_course_legs_raceRegistryId_sport_key" ON "race_course_legs"("raceRegistryId", "sport");
CREATE INDEX "race_course_legs_raceRegistryId_idx" ON "race_course_legs"("raceRegistryId");
CREATE INDEX "race_course_legs_courseId_idx" ON "race_course_legs"("courseId");

CREATE TABLE "race_course_segments" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "mileMarker" TEXT,
    "description" TEXT,
    "guideLandmarks" TEXT,
    "guideExperience" TEXT,
    "guideWater" TEXT,
    "guideFuel" TEXT,
    "guideElevation" TEXT,
    "runTip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "race_course_segments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "race_course_segments_courseId_order_key" ON "race_course_segments"("courseId", "order");
CREATE INDEX "race_course_segments_courseId_idx" ON "race_course_segments"("courseId");

ALTER TABLE "race_registry" ADD COLUMN "courseId" TEXT;
CREATE INDEX "race_registry_courseId_idx" ON "race_registry"("courseId");

ALTER TABLE "race_registry_course_segments" ADD COLUMN "guideExperience" TEXT;
ALTER TABLE "race_registry_course_segments" ADD COLUMN "guideFuel" TEXT;

ALTER TABLE "race_course_legs"
  ADD CONSTRAINT "race_course_legs_raceRegistryId_fkey"
  FOREIGN KEY ("raceRegistryId") REFERENCES "race_registry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "race_course_legs"
  ADD CONSTRAINT "race_course_legs_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "race_courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "race_course_segments"
  ADD CONSTRAINT "race_course_segments_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "race_courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "race_registry"
  ADD CONSTRAINT "race_registry_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "race_courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
