import type { activation_opportunities } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { generateId } from "@/lib/domain-runclub-leader";
import { prisma } from "@/lib/prisma";

const PUBLISH_STATUSES = new Set(["PUBLISHED", "CONFIRMED", "LIVE"]);
const LIVE_PHASES = new Set(["LIVE", "COMPLETED"]);

function citySlugFromOpportunity(row: activation_opportunities): string {
  const fromRegion = row.regionSlug?.trim();
  if (fromRegion) return fromRegion.toLowerCase();
  const city = row.city?.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (city) return city;
  return "activation";
}

/** Seed a draft city_runs row when an opportunity is published. Idempotent per opportunity. */
export async function seedCityRunFromOpportunity(
  opportunity: activation_opportunities,
): Promise<activation_opportunities> {
  const statusLive = PUBLISH_STATUSES.has(opportunity.status.toUpperCase());
  const phaseLive = LIVE_PHASES.has(opportunity.phase);
  if (!statusLive && !phaseLive) {
    return opportunity;
  }
  if (opportunity.seededCityRunId) {
    return opportunity;
  }
  if (!opportunity.proposedDay?.trim()) {
    return opportunity;
  }

  const raceLinked = Boolean(opportunity.raceRegistryId?.trim());
  const cityRunType = raceLinked ? ("RACE_SHAKEOUT" as const) : ("SPECIAL" as const);
  const runDay = opportunity.proposedDay.trim().slice(0, 10);
  const title = opportunity.name.trim().slice(0, 200) || "Activation run";
  const now = new Date();
  const runId = generateId();

  let timezone: string | null = null;
  let specialEventId: string | null = null;

  if (raceLinked && opportunity.raceRegistryId) {
    const race = await prisma.race_registry.findUnique({
      where: { id: opportunity.raceRegistryId },
      select: { timezone: true },
    });
    timezone = race?.timezone?.trim() || null;
  }

  if (cityRunType === "SPECIAL") {
    const parent = await prisma.special_events.create({
      data: {
        id: generateId(),
        name: title,
        title,
        description: opportunity.description?.trim() || null,
        eventDate: null,
        url: null,
        brandId: null,
        partnerExtras: Prisma.JsonNull,
        staffGeneratedId: null,
        updatedAt: now,
      },
      select: { id: true },
    });
    specialEventId = parent.id;
  }

  const meetUpNote = [opportunity.city, opportunity.state].filter(Boolean).join(", ") || null;

  await prisma.city_runs.create({
    data: {
      id: runId,
      title,
      runDay,
      timezone,
      meetUpPoint: meetUpNote || "Meetup TBD",
      meetUpNote,
      meetUpCity: opportunity.city,
      meetUpState: opportunity.state,
      description: opportunity.description,
      citySlug: citySlugFromOpportunity(opportunity),
      regionSlug: opportunity.regionSlug,
      cityRunType,
      raceRegistryId: opportunity.raceRegistryId,
      specialEventId,
      shakeoutSponsorName: opportunity.leadSponsorName,
      shakeoutClubName: opportunity.coordinatorName,
      totalMiles: opportunity.estimatedRunMileage,
      workflowStatus: "DEVELOP",
      published: false,
      updatedAt: now,
    },
  });

  return prisma.activation_opportunities.update({
    where: { id: opportunity.id },
    data: { seededCityRunId: runId, seededAt: now },
  });
}