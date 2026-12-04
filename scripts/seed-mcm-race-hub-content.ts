/**
 * Seed Marine Corps Marathon race hub welcome content on prod (announcement + shakeout).
 *
 * Usage (from gofastapp-mvp root):
 *   node scripts/with-env-local.mjs npx tsx scripts/seed-mcm-race-hub-content.ts
 *
 * Idempotent: skips when matching title / shakeout already exists for the registry.
 */
import { inferRegionSlugFromCitySlug } from "../lib/region-slug";
import { prisma } from "../lib/prisma";
import {
  citySlugFromRegistry,
  generateCityRunId,
} from "../lib/race-hub-shakeout-utils";
import { resolveActiveRaceByCompanyRaceId } from "../lib/race-hub-internal-company";
import { addCalendarDays, isDateKey } from "../lib/calendar-date";

const COMPANY_RACE_ID = "cmomycd2z0000l504nzfqyu8g";
const FALLBACK_STAFF_ID = "cmqpz9yqf0001i804hldtj0cz";

const WELCOME_TITLE = "Welcome to the MCM hub";
const WELCOME_BODY =
  "You are in the GoFast hub for Marine Corps Marathon. Check shakeouts, race-day updates, and chatter with runners training for The People's Marathon. Add your goal in My Races and say hi in the feed.";
const SHAKEOUT_TITLE = "Marine Corps Marathon shakeout";

async function resolveStaffId(): Promise<string> {
  const fromEnv = process.env.GOFAST_SEED_STAFF_ID?.trim();
  if (fromEnv) return fromEnv;
  const existing = await prisma.city_runs.findFirst({
    where: { staffGeneratedId: { not: null } },
    select: { staffGeneratedId: true },
  });
  return existing?.staffGeneratedId?.trim() || FALLBACK_STAFF_ID;
}

async function seedRegistryWelcome(raceId: string) {
  const existing = await prisma.race_registry.findUnique({
    where: { id: raceId },
    select: { description: true },
  });
  if (existing?.description?.trim()) {
    console.log(`race_registry.description already set for ${raceId}`);
    return;
  }

  await prisma.race_registry.update({
    where: { id: raceId },
    data: { description: WELCOME_BODY },
  });
  console.log(`Set race_registry.description welcome for ${raceId}`);
}

async function archiveLegacyWelcomeAnnouncement(raceId: string) {
  const legacy = await prisma.race_announcements.findFirst({
    where: { raceId, title: WELCOME_TITLE, archivedAt: null },
    select: { id: true },
  });
  if (!legacy) return;
  await prisma.race_announcements.update({
    where: { id: legacy.id },
    data: { archivedAt: new Date() },
  });
  console.log(`Archived legacy welcome announcement: ${legacy.id}`);
}

async function seedShakeout(
  race: NonNullable<Awaited<ReturnType<typeof resolveActiveRaceByCompanyRaceId>>>,
  staffGeneratedId: string,
) {
  const existing = await prisma.city_runs.findFirst({
    where: { raceRegistryId: race.id, title: SHAKEOUT_TITLE },
    select: { id: true },
  });
  if (existing) {
    console.log(`Shakeout already exists: ${existing.id}`);
    return existing.id;
  }

  if (!race.raceDay || !isDateKey(race.raceDay) || !race.timezone?.trim()) {
    throw new Error("Race requires canonical raceDay and IANA timezone before seeding");
  }
  const runDay = addCalendarDays(race.raceDay, -1);

  const citySlug = citySlugFromRegistry(race.city, race.slug);
  const id = generateCityRunId();
  const meetUpPoint = "National Mall area — details in hub RSVP";

  const run = await prisma.city_runs.create({
    data: {
      id,
      title: SHAKEOUT_TITLE,
      runDay,
      meetUpPoint,
      description:
        "Easy shakeout run the day before MCM. RSVP here so we know who is coming.",
      totalMiles: 3,
      pace: "Easy / conversational",
      startTimeHour: 10,
      startTimeMinute: 0,
      startTimePeriod: "AM",
      citySlug,
      regionSlug: inferRegionSlugFromCitySlug(citySlug),
      raceRegistryId: race.id,
      staffGeneratedId,
      workflowStatus: "DEVELOP",
      published: true,
      cityRunType: "RACE_SHAKEOUT",
      updatedAt: new Date(),
    },
  });
  console.log(`Created shakeout city_run: ${run.id} (${run.runDay})`);
  return run.id;
}

async function main() {
  const race = await resolveActiveRaceByCompanyRaceId(COMPANY_RACE_ID);
  if (!race) {
    throw new Error(`No active race_registry for companyRaceId ${COMPANY_RACE_ID}`);
  }

  console.log(`Registry ${race.id} slug=${race.slug}`);

  const staffGeneratedId = await resolveStaffId();
  await seedRegistryWelcome(race.id);
  await archiveLegacyWelcomeAnnouncement(race.id);
  await seedShakeout(race, staffGeneratedId);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
