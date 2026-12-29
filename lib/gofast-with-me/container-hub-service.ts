import { Prisma, PublicTrainingPlanVisibility } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getAthleteById } from '@/lib/domain-athlete';
import {
  loadPublicAthletePage,
  normalizeHandle,
  type PublicAthletePayload,
} from '@/lib/server/load-public-athlete-page';
import {
  computeAllPublicPlanWeeks,
  getPublicPlanBySlug,
  listPublicPlansForAthlete,
} from '@/lib/training/public-plan-service';
import { currentTrainingWeekNumber, effectiveTrainingWeekCount } from '@/lib/training/plan-utils';
import type { PublicPlanWeek } from '@/lib/training/public-plan-service';
import {
  athleteCommunityRelationship,
} from '@/lib/gofast-with-me/athlete-community-access';
import type { MappedContainerMessage } from '@/lib/gofast-with-me/container-message-map';
import {
  listPublishedAthleteTips,
  type AthleteTipPayload,
} from '@/lib/gofast-with-me/athlete-tips';
import {
  listPublishedAthleteRunRoutes,
  type AthleteRunRoutePayload,
} from '@/lib/gofast-with-me/athlete-run-routes';
import type { ActivityPostPayload } from '@/lib/gofast-with-me/activity-posts';
import type { WorkoutStoryPayload } from '@/lib/gofast-with-me/workout-stories';
import type { RecentAthleteActivityPayload } from '@/lib/gofast-with-me/recent-athlete-activities';
import { parseAthleteRaceMainSnap } from '@/lib/training/plan-race-snapshots';
import {
  listPublicInstagramMedia,
  type AthleteInstagramMediaPayload,
} from '@/lib/gofast-with-me/instagram-hydration';
import type {
  GoFastWithMeChasingGoal,
  GoFastWithMeTrainingFor,
  GoFastWithMeTrainingSummary,
} from '@/lib/gofast-with-me/training-for-types';
import type { AttendedClubRunPayload } from '@/lib/gofast-with-me/attended-club-runs';

export type ContainerHubMessage = MappedContainerMessage;
export type { GoFastWithMeChasingGoal, GoFastWithMeTrainingFor, GoFastWithMeTrainingSummary };

export type ContainerHubPayload = {
  /** Owner of this athlete community. */
  isOwner: boolean;
  /** Caller follows this athlete (not enrollment in a training plan). */
  isFollowing: boolean;
  /** Can post Chatter and use follower interactions. */
  canParticipate: boolean;
  /** @deprecated use isOwner */
  isHost: boolean;
  /** @deprecated use isFollowing */
  isMember: boolean;
  /** @deprecated use canParticipate */
  canAccessFeed: boolean;
  host: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    gofastHandle: string | null;
    photoURL: string | null;
    instagramUsername: string | null;
  };
  memberCount: number;
  members: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    photoURL: string | null;
    gofastHandle: string | null;
    joinedAt: string;
  }[];
  upcomingRuns: NonNullable<PublicAthletePayload>['upcomingRuns'];
  publishedPlan: {
    planId: string;
    slug: string;
    name: string;
    publicDescription: string | null;
    totalWeeks: number;
    currentWeekNumber: number;
    weeks: PublicPlanWeek[];
    /** False when owner-only preview of an unpublished active plan. */
    isPublic: boolean;
    raceRegistryId: string | null;
    raceName: string | null;
    raceDate: string | null;
    distanceLabel: string | null;
    distanceMeters: number | null;
    sourceAuthorAthleteId: string;
  } | null;
  trainingFor: GoFastWithMeTrainingFor;
  messages: ContainerHubMessage[];
  tips: AthleteTipPayload[];
  runRoutes: AthleteRunRoutePayload[];
  instagramMedia: AthleteInstagramMediaPayload[];
  workoutStories: WorkoutStoryPayload[];
  activityPosts: ActivityPostPayload[];
  recentActivities: RecentAthleteActivityPayload[];
  attendedClubRuns: AttendedClubRunPayload[];
  /** Next scheduled workout to emulate (from public athlete page). */
  nextWorkout: {
    id: string;
    title: string;
    workoutType: string;
    date: string | null;
    description: string | null;
    trainingIntent: string | null;
  } | null;
  /** Latest published training reflection preview. */
  reflectionPreview: {
    id: string;
    caption: string | null;
    publishedAt: string;
  } | null;
  nextRace: NonNullable<PublicAthletePayload>['nextRace'];
  hostBio: string | null;
};

export type AthleteCommunityPayload = ContainerHubPayload & {
  handle: string;
};

type HubPlanStrip = NonNullable<ContainerHubPayload['publishedPlan']>;

type PlanWeekRace = {
  name: string;
  raceDate: Date;
  distanceMeters: number | null;
  distanceLabel?: string | null;
  id?: string;
};

function resolvePlanRaceRegistryId(plan: {
  raceId: string | null;
  athlete_race?: { raceRegistryId?: string | null } | null;
}): string | null {
  return plan.athlete_race?.raceRegistryId ?? plan.raceId ?? null;
}

function raceForPlanWeeks(plan: {
  athlete_race?: PlanWeekRace | null;
  athleteRaceMainSnap?: unknown;
  race_registry: PlanWeekRace | null;
}): PlanWeekRace | null {
  const snap = plan.athlete_race;
  if (snap) {
    return {
      name: snap.name,
      raceDate: snap.raceDate,
      distanceMeters: snap.distanceMeters,
      distanceLabel: snap.distanceLabel ?? null,
      id: snap.id,
    };
  }
  const mainSnap = parseAthleteRaceMainSnap(plan.athleteRaceMainSnap);
  if (mainSnap) {
    return {
      name: mainSnap.name,
      raceDate: new Date(mainSnap.raceDate),
      distanceMeters: mainSnap.distanceMeters,
      distanceLabel: mainSnap.distanceLabel ?? null,
    };
  }
  return plan.race_registry;
}

export async function buildPlanStripFromTrainingPlan(plan: {
  id: string;
  athleteId: string;
  name: string;
  publicSlug: string | null;
  publicDescription?: string | null;
  publicVisibility: PublicTrainingPlanVisibility | null;
  startDate: Date;
  totalWeeks: number;
  planSchedule: unknown;
  raceId: string | null;
  race_registry: PlanWeekRace | null;
  athlete_race?: (PlanWeekRace & { raceRegistryId?: string }) | null;
  athleteRaceMainSnap?: unknown;
}): Promise<HubPlanStrip | null> {
  if (!plan.planSchedule) return null;

  const race = raceForPlanWeeks(plan);
  const raceDate = race?.raceDate ?? null;
  const effectiveWeeks = effectiveTrainingWeekCount(
    plan.startDate,
    plan.totalWeeks,
    raceDate
  );
  const weeks = await computeAllPublicPlanWeeks({
    planSchedule: plan.planSchedule,
    startDate: plan.startDate,
    totalWeeks: plan.totalWeeks,
    race_registry: race,
  });
  if (weeks.length === 0) return null;

  const raceRegistryId = resolvePlanRaceRegistryId(plan);

  return {
    planId: plan.id,
    slug: plan.publicSlug?.trim() || plan.id,
    name: plan.name,
    publicDescription: plan.publicDescription?.trim() || null,
    totalWeeks: effectiveWeeks,
    currentWeekNumber: currentTrainingWeekNumber(plan.startDate, effectiveWeeks),
    weeks,
    isPublic: plan.publicVisibility === PublicTrainingPlanVisibility.PUBLIC,
    raceRegistryId,
    raceName: race?.name ?? null,
    raceDate: raceDate?.toISOString() ?? null,
    distanceLabel: race?.distanceLabel ?? plan.race_registry?.distanceLabel ?? null,
    distanceMeters: race?.distanceMeters ?? null,
    sourceAuthorAthleteId: plan.athleteId,
  };
}

/** First PUBLIC published plan strip for an athlete (no owner-only preview). */
export async function loadPublicPublishedPlanStrip(
  hostAthleteId: string
): Promise<HubPlanStrip | null> {
  const publicRows = await listPublicPlansForAthlete(hostAthleteId);
  const firstPublic = publicRows.find((p) => p.publicSlug?.trim());
  if (!firstPublic?.publicSlug) return null;
  const plan = await getPublicPlanBySlug(firstPublic.publicSlug);
  if (
    !plan ||
    plan.publicVisibility !== PublicTrainingPlanVisibility.PUBLIC ||
    !plan.planSchedule
  ) {
    return null;
  }
  const strip = await buildPlanStripFromTrainingPlan(plan);
  if (!strip?.isPublic) return null;
  return strip;
}

/** Public published plan for followers; owner also sees active plan weeks when not published yet. */
async function loadHubPlanStrip(
  hostAthleteId: string,
  isOwner: boolean
): Promise<HubPlanStrip | null> {
  const publicRows = await listPublicPlansForAthlete(hostAthleteId);
  const firstPublic = publicRows.find((p) => p.publicSlug?.trim());
  if (firstPublic?.publicSlug) {
    const plan = await getPublicPlanBySlug(firstPublic.publicSlug);
    if (
      plan &&
      plan.publicVisibility !== PublicTrainingPlanVisibility.ARCHIVED &&
      plan.planSchedule
    ) {
      const strip = await buildPlanStripFromTrainingPlan(plan);
      if (strip) return strip;
    }
  }

  if (!isOwner) return null;

  const active = await prisma.training_plans.findFirst({
    where: {
      athleteId: hostAthleteId,
      planSchedule: { not: Prisma.JsonNull },
    },
    orderBy: { updatedAt: 'desc' },
    select: {
      id: true,
      athleteId: true,
      name: true,
      publicSlug: true,
      publicDescription: true,
      publicVisibility: true,
      startDate: true,
      totalWeeks: true,
      planSchedule: true,
      raceId: true,
      race_registry: {
        select: {
          id: true,
          name: true,
          raceDate: true,
          distanceMeters: true,
          distanceLabel: true,
        },
      },
      athlete_race: {
        select: {
          raceRegistryId: true,
          name: true,
          raceDate: true,
          distanceMeters: true,
          distanceLabel: true,
        },
      },
    },
  });

  if (!active?.planSchedule) return null;
  return buildPlanStripFromTrainingPlan(active);
}

async function resolveFollowRelationship(
  hostAthleteId: string,
  callerAthleteId: string | null
): Promise<{ isOwner: boolean; isFollowing: boolean; canParticipate: boolean }> {
  if (!callerAthleteId || callerAthleteId === hostAthleteId) {
    return athleteCommunityRelationship({
      hostAthleteId,
      callerAthleteId,
      hasMembership: false,
    });
  }
  const membership = await prisma.gfwm_athlete.findUnique({
    where: {
      athleteId_memberAthleteId: {
        athleteId: hostAthleteId,
        memberAthleteId: callerAthleteId,
      },
    },
  });
  return athleteCommunityRelationship({
    hostAthleteId,
    callerAthleteId,
    hasMembership: Boolean(membership),
  });
}

export async function loadAthleteCommunityForHost(
  hostAthleteId: string,
  callerAthleteId: string | null,
  options?: { messageTopic?: string; messageLimit?: number }
): Promise<ContainerHubPayload | null> {
  const host = await getAthleteById(hostAthleteId);
  if (!host) return null;

  const relationship = await resolveFollowRelationship(host.id, callerAthleteId);

  const handle = host.gofastHandle?.trim();
  const publicPage = handle ? await loadPublicAthletePage(handle) : null;

  const [memberRows, memberCount, publishedPlan, tips, runRoutes, instagramMedia] =
    await Promise.all([
      prisma.gfwm_athlete.findMany({
        where: { athleteId: host.id },
        orderBy: { joinedAt: 'desc' },
        take: 24,
        include: {
          memberAthlete: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              photoURL: true,
              gofastHandle: true,
            },
          },
        },
      }),
      prisma.gfwm_athlete.count({ where: { athleteId: host.id } }),
      loadHubPlanStrip(host.id, relationship.isOwner),
      listPublishedAthleteTips(host.id, 6, 'feed'),
      listPublishedAthleteRunRoutes(host.id),
      listPublicInstagramMedia(host.id, 5),
    ]);

  const firstReflection = publicPage?.trainingReflections?.[0];
  const firstWorkout = publicPage?.upcomingWorkouts?.[0];
  const hostBio =
    publicPage?.gofastWithMe?.gofastWithMeBio?.trim() ||
    publicPage?.athlete.bio?.trim() ||
    null;

  void options;

  return {
    isOwner: relationship.isOwner,
    isFollowing: relationship.isFollowing,
    canParticipate: relationship.canParticipate,
    isHost: relationship.isOwner,
    isMember: relationship.isFollowing,
    canAccessFeed: relationship.canParticipate,
    host: {
      id: host.id,
      firstName: host.firstName,
      lastName: host.lastName,
      gofastHandle: host.gofastHandle,
      photoURL: host.photoURL,
      instagramUsername: host.instagramUsername?.trim() || host.instagram?.trim() || null,
    },
    memberCount,
    members: memberRows.map((r) => ({
      id: r.memberAthlete.id,
      firstName: r.memberAthlete.firstName,
      lastName: r.memberAthlete.lastName,
      photoURL: r.memberAthlete.photoURL,
      gofastHandle: r.memberAthlete.gofastHandle,
      joinedAt: r.joinedAt.toISOString(),
    })),
    upcomingRuns: publicPage?.upcomingRuns ?? [],
    publishedPlan,
    trainingFor: {
      trainingSummary: publicPage?.trainingSummary ?? null,
      primaryChasingGoal: publicPage?.primaryChasingGoal ?? null,
    },
    messages: [],
    tips,
    runRoutes,
    instagramMedia,
    workoutStories: [],
    activityPosts: [],
    recentActivities: [],
    attendedClubRuns: [],
    nextWorkout: firstWorkout
      ? {
          id: firstWorkout.id,
          title: firstWorkout.title,
          workoutType: firstWorkout.workoutType,
          date: firstWorkout.date,
          description: firstWorkout.description ?? null,
          trainingIntent: firstWorkout.trainingIntent ?? null,
        }
      : null,
    reflectionPreview: firstReflection
      ? {
          id: firstReflection.id,
          caption: firstReflection.caption,
          publishedAt: firstReflection.publishedAt,
        }
      : null,
    nextRace: publicPage?.nextRace ?? null,
    hostBio,
  };
}

export async function loadAthleteCommunityByHandle(
  rawHandle: string,
  callerAthleteId: string | null,
  options?: { messageTopic?: string; messageLimit?: number }
): Promise<AthleteCommunityPayload | null> {
  const publicPage = await loadPublicAthletePage(rawHandle);
  if (!publicPage?.athlete.id) return null;

  const payload = await loadAthleteCommunityForHost(
    publicPage.athlete.id,
    callerAthleteId,
    options
  );
  if (!payload) return null;

  const handle =
    publicPage.athlete.gofastHandle?.trim() ||
    normalizeHandle(rawHandle);

  return { ...payload, handle };
}

/** Authenticated hub boot — requires caller id. */
export async function loadContainerHubForHost(
  hostAthleteId: string,
  callerAthleteId: string,
  options?: { messageTopic?: string; messageLimit?: number }
): Promise<ContainerHubPayload | null> {
  return loadAthleteCommunityForHost(hostAthleteId, callerAthleteId, options);
}
