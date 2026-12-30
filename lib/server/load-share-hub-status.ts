import { prisma } from "@/lib/prisma";
import { listPublicPlansForAthlete } from "@/lib/training/public-plan-service";
import type { ShareHubStatus } from "@/lib/profile/share-creator-card-logic";

import { athletePublicProfileUrl } from "@/lib/athlete-profile/public-slug";
import { addCalendarDays, dateKeyFromDate } from "@/lib/calendar-date";
import { isCityRunPast } from "@/lib/city-run-clock";

export async function loadShareHubStatus(athleteId: string): Promise<ShareHubStatus> {
  const now = new Date();

  const [athlete, activePlan, publishedPlanRows, upcomingHostedRuns, memberships] =
    await Promise.all([
      prisma.athlete.findUnique({
        where: { id: athleteId },
        select: {
          gofastHandle: true,
          publicSlug: true,
          profilePublicType: true,
        },
      }),
      prisma.training_plans.findFirst({
        where: { athleteId, lifecycleStatus: "ACTIVE" },
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          name: true,
          planSchedule: true,
          startDate: true,
          totalWeeks: true,
          publicSlug: true,
          publicVisibility: true,
          publicDescription: true,
          publicPublishedAt: true,
          goalRaceTime: true,
          race_registry: {
            select: {
              name: true,
              distanceLabel: true,
              distanceMeters: true,
            },
          },
        },
      }),
      listPublicPlansForAthlete(athleteId),
      prisma.city_runs.findMany({
        where: {
          athleteGeneratedId: athleteId,
          published: true,
          runDay: { gte: addCalendarDays(dateKeyFromDate(now), -1) },
        },
        select: {
          runDay: true,
          timezone: true,
          startTimeHour: true,
          startTimeMinute: true,
          startTimePeriod: true,
        },
      }),
      prisma.run_crew_memberships.findMany({
        where: { athleteId },
        select: { role: true },
      }),
    ]);

  const upcomingHostedRunCount = upcomingHostedRuns.filter((run) =>
    Boolean(run.timezone) && !isCityRunPast({
      runDay: run.runDay,
      timezone: run.timezone!,
      startTimeHour: run.startTimeHour,
      startTimeMinute: run.startTimeMinute,
      startTimePeriod: run.startTimePeriod,
    }, now.getTime())
  ).length;
  const handle = athlete?.gofastHandle?.trim() || null;
  const hasSchedule =
    activePlan?.planSchedule != null &&
    Array.isArray(activePlan.planSchedule) &&
    (activePlan.planSchedule as unknown[]).length > 0;

  const isPublished =
    !!activePlan?.publicSlug && activePlan.publicVisibility === "PUBLIC";

  const publishedPlans = publishedPlanRows.filter(
    (p) => p.publicVisibility === "PUBLIC"
  );

  const adminCount = memberships.filter((m) => m.role === "admin" || m.role === "manager").length;

  return {
    profile: {
      hasHandle: !!handle,
      gofastHandle: handle,
      isGoFastContainer: athlete?.profilePublicType === 'GOFAST_WITH_ME',
      isGoFastWithMe: athlete?.profilePublicType === 'GOFAST_WITH_ME',
      publicPageUrl: athlete ? athletePublicProfileUrl(athlete) : null,
      upcomingPublicRuns: upcomingHostedRunCount,
      publishedPlans: publishedPlans.length,
    },
    plan: {
      hasActivePlan: !!activePlan,
      planId: activePlan?.id ?? null,
      planName: activePlan?.name ?? null,
      hasSchedule,
      isPublished,
      publicSlug: activePlan?.publicSlug ?? null,
      publicVisibility: activePlan?.publicVisibility ?? null,
      publicDescription: activePlan?.publicDescription ?? null,
      publicPublishedAt: activePlan?.publicPublishedAt?.toISOString() ?? null,
      startDate: activePlan?.startDate?.toISOString() ?? null,
      totalWeeks: activePlan?.totalWeeks ?? null,
      raceName: activePlan?.race_registry?.name ?? null,
      raceDistanceLabel:
        activePlan?.race_registry?.distanceLabel ??
        (activePlan?.race_registry?.distanceMeters
          ? `${Math.round(activePlan.race_registry.distanceMeters / 1609.34)} mi`
          : null),
      goalRaceTime: activePlan?.goalRaceTime ?? null,
    },
    run: {
      upcomingHostedRuns: upcomingHostedRunCount,
    },
    runcrew: {
      membershipCount: memberships.length,
      adminCount,
    },
  };
}
