import { getActiveCommitmentSnapshotForAthlete } from '@/lib/sponsorship/commitment-service';
import { prisma } from '@/lib/prisma';
import { getJoinableCohortForHost } from '@/lib/training/cohort-service';
import { listPublicPlansForAthlete, mapPublishedPlanCard } from '@/lib/training/public-plan-service';
import {
  normalizeGoFastWithMeSlug,
  resolveAthleteByPublicSlug,
} from '@/lib/gofast-with-me/gofast-with-me-service';
import { athletePublicSlugSegment } from '@/lib/athlete-profile/public-slug';
import {
  athletePublicIdentitySelect,
  athletePublicKitSelect,
  athletePublicSlimSelect,
  athletePublicStatsSelect,
} from '@/lib/athlete-profile/selects';
import {
  followAthleteHeadline,
  resolvePublicActions,
} from '@/lib/gofast-with-me/resolve-public-actions';
import { getGoFastAppPublicUrl } from '@/lib/gofast-app-public-url';
import { listPublishedAthleteTips } from '@/lib/gofast-with-me/athlete-tips';
import { listPublishedAthleteRunRoutes } from '@/lib/gofast-with-me/athlete-run-routes';
import { listPublicInstagramMedia } from '@/lib/gofast-with-me/instagram-hydration';
import { localTodayKey, currentTrainingWeekNumber, effectiveTrainingWeekCount } from '@/lib/training/plan-utils';
import {
  buildPublicTrainingFor,
  serializePublicAthleteRace,
} from '@/lib/gofast-with-me/public-training-for';
import {
  getAthleteCompanyForAthlete,
  toPublicAthleteCompany,
} from '@/lib/athlete-company/athlete-company-service';
import { listPublicUpcomingRunsForAthlete } from '@/lib/public-athlete-upcoming-runs';
import { listPublishedActivityPosts } from '@/lib/gofast-with-me/activity-posts';
import { coachStorefrontAvailable } from '@/lib/athlete-coach/coach-storefront-available';
import {
  isGoFastWithMeProfile,
  profileTierFromPublicType,
} from '@/lib/athlete-profile/public-profile-type';
import { formatFinishTimeSeconds } from '@/lib/athlete-profile/format-finish-time';

const METERS_PER_MILE = 1609.344;

function buildPublicPersonalStats(athlete: {
  milePR: number | null;
  fiveKPR: number | null;
  tenKPR: number | null;
  halfMarathonPR: number | null;
  marathonPR: number | null;
  halfMarathonsCompleted: number | null;
  marathonsCompleted: number | null;
  ultrasCompleted: number | null;
  bostonMarathonsCompleted: number | null;
  longestRaceCompleted: string | null;
  yearsRunning: number | null;
  athleticAccomplishments: string | null;
}) {
  const prs = {
    mile: formatFinishTimeSeconds(athlete.milePR),
    fiveK: formatFinishTimeSeconds(athlete.fiveKPR),
    tenK: formatFinishTimeSeconds(athlete.tenKPR),
    halfMarathon: formatFinishTimeSeconds(athlete.halfMarathonPR),
    marathon: formatFinishTimeSeconds(athlete.marathonPR),
  };
  const counts = {
    halfMarathonsCompleted:
      athlete.halfMarathonsCompleted != null && athlete.halfMarathonsCompleted > 0
        ? athlete.halfMarathonsCompleted
        : null,
    marathonsCompleted:
      athlete.marathonsCompleted != null && athlete.marathonsCompleted > 0
        ? athlete.marathonsCompleted
        : null,
    ultrasCompleted:
      athlete.ultrasCompleted != null && athlete.ultrasCompleted > 0 ? athlete.ultrasCompleted : null,
    bostonMarathonsCompleted:
      athlete.bostonMarathonsCompleted != null && athlete.bostonMarathonsCompleted > 0
        ? athlete.bostonMarathonsCompleted
        : null,
    yearsRunning:
      athlete.yearsRunning != null && athlete.yearsRunning > 0 ? athlete.yearsRunning : null,
  };
  const longestRaceCompleted = athlete.longestRaceCompleted?.trim() || null;
  const athleticAccomplishments = athlete.athleticAccomplishments?.trim() || null;
  const hasAny =
    Object.values(prs).some(Boolean) ||
    Object.values(counts).some((v) => v != null) ||
    longestRaceCompleted ||
    athleticAccomplishments;
  if (!hasAny) return null;
  return { prs, counts, longestRaceCompleted, athleticAccomplishments };
}

async function loadRecentRaceResults(athleteId: string) {
  const rows = await prisma.athlete_race_results.findMany({
    where: { athleteId },
    orderBy: [{ raceDate: 'desc' }, { createdAt: 'desc' }],
    take: 8,
    select: {
      finishTimeSeconds: true,
      officialFinishTime: true,
      distanceLabel: true,
      raceDate: true,
      athlete_race: {
        select: { name: true, distanceLabel: true, raceDate: true },
      },
      race_registry: { select: { name: true } },
    },
  });

  return rows
    .map((row) => {
      const raceName =
        row.athlete_race?.name?.trim() ||
        row.race_registry?.name?.trim() ||
        null;
      const raceDate =
        row.raceDate?.toISOString() ??
        row.athlete_race?.raceDate?.toISOString() ??
        null;
      const distance = row.distanceLabel?.trim() || row.athlete_race?.distanceLabel?.trim() || null;
      const finishTimeSeconds = row.finishTimeSeconds ?? null;
      const finishTimeDisplay =
        formatFinishTimeSeconds(finishTimeSeconds) || row.officialFinishTime?.trim() || null;
      if (!raceName && !raceDate) return null;
      return {
        raceName,
        raceDate,
        distance,
        finishTimeSeconds,
        finishTimeDisplay,
        resultUrl: null as string | null,
      };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);
}

const athleteRaceSnapshotSelect = {
  id: true,
  raceRegistryId: true,
  name: true,
  raceDate: true,
  city: true,
  state: true,
  distanceLabel: true,
  distanceMeters: true,
  slug: true,
  logoUrl: true,
  goalName: true,
  goalDistance: true,
  goalTime: true,
  isPrimaryRace: true,
} as const;

export function normalizeHandle(raw: string): string {
  return normalizeGoFastWithMeSlug(raw);
}

function startOfWeekMonday(now: Date): Date {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  // Monday = start of week. JS getDay: Sun=0, Mon=1, ...
  const day = d.getDay();
  const diff = (day + 6) % 7;
  d.setDate(d.getDate() - diff);
  return d;
}

/**
 * Load every piece of data the public profile page needs in a single shaped payload.
 * Used by both the RSC page (`/u/[handle]`) and the public API route.
 *
 * Returns null when the handle does not resolve to an athlete.
 */
function spineGofastWithMeProjection(
  athlete: {
    tagline: string | null;
    aboutMe: string | null;
    bio: string | null;
    coverPhotoUrl: string | null;
    myBestRunPhotoURL: string | null;
    athleticAccomplishments: string | null;
    gofastHandle: string | null;
  },
  segment: string
) {
  return {
    gofastSlugSnapshot: segment,
    welcome: athlete.tagline,
    gofastWithMeBio: athlete.bio?.trim() || null,
    myAchievements: athlete.athleticAccomplishments,
    gofastWithMePhotoUrl:
      athlete.coverPhotoUrl?.trim() ||
      athlete.myBestRunPhotoURL?.trim() ||
      null,
    whatYoullSeeHere: null,
    sportFocus: null,
    modelFocus: null,
    gofastWithMePhotoFocusX: null,
    gofastWithMePhotoFocusY: null,
    gofastWithMePhotoZoom: null,
    gofastWithMePhotoType: null,
    creatorType: null,
    coachSpecialty: null,
    instagramDescription: null,
    runnerStory: null,
    runnerStoryTitle: null,
    runnerStoryPhotoUrl: null,
  };
}

export async function loadAthletePublicProfile(rawHandle: string) {
  const handle = normalizeHandle(rawHandle || '');
  if (!handle) return null;

  const resolved = await resolveAthleteByPublicSlug(handle);
  if (!resolved) return null;

  const athlete = await prisma.athlete.findUnique({
    where: { id: resolved.id },
    select: {
      ...athletePublicSlimSelect,
      ...athletePublicIdentitySelect,
      ...athletePublicKitSelect,
      ...athletePublicStatsSelect,
      myBestRunPhotoURL: true,
      primarySport: true,
      instagramUserId: true,
    },
  });

  if (!athlete) return null;
  const segment = athletePublicSlugSegment(athlete);
  if (!segment) return null;

  const athletePublic = {
    id: athlete.id,
    gofastHandle: athlete.gofastHandle,
    firstName: athlete.firstName,
    lastName: athlete.lastName,
    photoURL: athlete.photoURL,
    myBestRunPhotoURL: athlete.myBestRunPhotoURL,
    bio: athlete.bio?.trim() || null,
    city: athlete.city,
    state: athlete.state,
    primarySport: athlete.primarySport,
    tagline: athlete.tagline,
    coverPhotoUrl: athlete.coverPhotoUrl,
    fiveKPace: athlete.fiveKPace,
    weeklyMileage: athlete.weeklyMileage,
    instagram: athlete.instagram,
    instagramUsername: athlete.instagramUsername,
    instagramConnected: Boolean(athlete.instagramUserId),
    instagramFollowers: athlete.instagramFollowers ?? null,
    stravaProfileUrl: athlete.stravaProfileUrl?.trim() || null,
    stravaFollowers: athlete.stravaFollowers ?? null,
    whyIRun: athlete.whyIRun?.trim() || null,
  };

  if (!isGoFastWithMeProfile(athlete.profilePublicType)) {
    return {
      profilePublicType: athlete.profilePublicType,
      profileTier: profileTierFromPublicType(athlete.profilePublicType),
      isGoFastWithMe: false,
      isGoFastContainer: false,
      hostAthleteId: athlete.id,
      containerMemberCount: 0,
      containerRecentMembers: [],
      joinableGroupTraining: null,
      publishedPlans: [],
      gofastWithMe: null,
      nextRace: null,
      coachingPageUrl: null,
      coachingTeaser: null,
      publicActions: [],
      athlete: athletePublic,
      trainingFor: null,
      athleteRaces: [],
      trainingSummary: null,
      primaryChasingGoal: null,
      lastRun: null,
      weeklyMilesThisWeek: 0,
      signedUpRaces: [],
      upcomingWorkouts: [],
      upcomingRuns: [],
      trainingReflections: [],
      athleteTips: [],
      athleteRunRoutes: [],
      instagramMedia: [],
      activeSponsorship: null,
      athleteCompany: null,
    };
  }

  const gofastWithMe = spineGofastWithMeProjection(athlete, segment);

  const now = new Date();
  const todayKey = localTodayKey();
  const startOfTodayUtc = new Date(`${todayKey}T00:00:00.000Z`);
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const weekStart = startOfWeekMonday(now);

  const coachingTeaser = await coachStorefrontAvailable(athlete.id, athlete.gofastHandle);
  const coachingPageUrl = coachingTeaser?.coachPageUrl ?? null;

  const [
    athleteRaceRows,
    plan,
    lastActivity,
    workoutRows,
    weeklyAggregate,
    athleteTips,
    athleteRunRoutes,
    instagramMedia,
  ] = await Promise.all([
    prisma.athlete_races.findMany({
      where: { athleteId: athlete.id },
      select: athleteRaceSnapshotSelect,
      orderBy: { raceDate: 'asc' },
      take: 24,
    }),
    prisma.training_plans.findFirst({
      where: { athleteId: athlete.id, lifecycleStatus: 'ACTIVE' },
      orderBy: { updatedAt: 'desc' },
      select: {
        name: true,
        startDate: true,
        totalWeeks: true,
        athleteRaceId: true,
        athlete_race: { select: athleteRaceSnapshotSelect },
      },
    }),
    prisma.athlete_activities.findFirst({
      where: { athleteId: athlete.id, ingestionStatus: 'MATCHED' },
      orderBy: { startTime: 'desc' },
      select: {
        activityName: true,
        startTime: true,
        distance: true,
        duration: true,
        activityType: true,
        source: true,
        summaryPolyline: true,
      },
    }),
    prisma.workouts.findMany({
      where: { athleteId: athlete.id, date: { gte: startOfToday } },
      orderBy: { date: 'asc' },
      take: 12,
      select: {
        id: true,
        title: true,
        workoutType: true,
        date: true,
        description: true,
        trainingIntent: true,
        prescriptionNarrative: true,
      },
    }),
    prisma.athlete_activities.aggregate({
      where: {
        athleteId: athlete.id,
        ingestionStatus: 'MATCHED',
        startTime: { gte: weekStart },
      },
      _sum: { distance: true },
    }),
    listPublishedAthleteTips(athlete.id, 6, 'landing'),
    listPublishedAthleteRunRoutes(athlete.id),
    listPublicInstagramMedia(athlete.id, 5),
  ]);

  const athleteRaces = athleteRaceRows.map(serializePublicAthleteRace);

  // Temporary compatibility alias for existing app consumers. Canonical public
  // consumers use athleteRaces and athleteRaceId.
  const signedUpRaces = athleteRaces.map((race) => ({
    ...race,
    id: race.raceRegistryId,
  }));

  const [upcomingRuns, trainingReflections] = await Promise.all([
    listPublicUpcomingRunsForAthlete(athlete.id, 20),
    listPublishedActivityPosts(athlete.id, 24),
  ]);

  const planRace = plan?.athlete_race ?? null;
  const explicitPrimary = athleteRaceRows.find((r) => r.isPrimaryRace) ?? null;

  const primaryAthleteRace =
    explicitPrimary ??
    planRace ??
    athleteRaceRows.find(
      (r) =>
        r.raceDate >= now &&
        (r.goalTime?.trim() || r.goalName?.trim() || r.goalDistance?.trim())
    ) ??
    athleteRaceRows.find((r) => r.raceDate >= now) ??
    null;

  const publicPlansForRace = primaryAthleteRace
    ? await prisma.training_plans.findMany({
        where: {
          athleteId: athlete.id,
          athleteRaceId: primaryAthleteRace.id,
          publicVisibility: 'PUBLIC',
        },
        orderBy: { publicPublishedAt: 'desc' },
        select: {
          id: true,
          athleteRaceId: true,
          name: true,
          publicSlug: true,
          publicDescription: true,
          totalWeeks: true,
        },
      })
    : [];

  const trainingSummary = plan
    ? (() => {
        const raceDate = planRace?.raceDate ?? null;
        const effectiveWeeks = effectiveTrainingWeekCount(
          plan.startDate,
          plan.totalWeeks,
          raceDate
        );
        return {
          planName: plan.name,
          startDate: plan.startDate.toISOString(),
          totalWeeks: effectiveWeeks,
          currentWeekNumber: currentTrainingWeekNumber(plan.startDate, effectiveWeeks),
          athleteRaceId: plan.athleteRaceId ?? plan.athlete_race?.id ?? null,
          raceName: planRace?.name ?? null,
          raceDate: planRace?.raceDate.toISOString() ?? null,
          raceCity: planRace?.city ?? null,
          raceState: planRace?.state ?? null,
          raceDistanceLabel: planRace?.distanceLabel ?? null,
        };
      })()
    : null;

  const trainingFor = primaryAthleteRace
    ? buildPublicTrainingFor({
        athleteRace: primaryAthleteRace,
        publicPlans: publicPlansForRace,
        isPrimaryRace: Boolean(primaryAthleteRace.isPrimaryRace),
      })
    : null;

  const primaryChasingGoal = primaryAthleteRace
    ? {
        id: primaryAthleteRace.id,
        athleteRaceId: primaryAthleteRace.id,
        name: primaryAthleteRace.goalName,
        distance: primaryAthleteRace.goalDistance ?? '',
        goalTime: primaryAthleteRace.goalTime,
        targetByDate: primaryAthleteRace.raceDate.toISOString(),
        raceName: primaryAthleteRace.name,
        raceSlug: primaryAthleteRace.slug,
        raceLogoUrl: primaryAthleteRace.logoUrl,
        raceDate: primaryAthleteRace.raceDate.toISOString(),
        raceCity: primaryAthleteRace.city,
        raceState: primaryAthleteRace.state,
        raceDistanceLabel: primaryAthleteRace.distanceLabel,
      }
    : null;

  const lastRun =
    lastActivity?.startTime != null
      ? {
          activityName: lastActivity.activityName,
          startTime: lastActivity.startTime.toISOString(),
          distanceMiles:
            lastActivity.distance != null && lastActivity.distance > 0
              ? lastActivity.distance / METERS_PER_MILE
              : null,
          durationSeconds: lastActivity.duration ?? null,
          activityType: lastActivity.activityType,
          source: lastActivity.source ?? null,
          summaryPolyline: lastActivity.summaryPolyline ?? null,
        }
      : null;

  const upcomingWorkouts = workoutRows.map((w) => ({
    id: w.id,
    title: w.title,
    workoutType: w.workoutType,
    date: w.date ? w.date.toISOString() : null,
    description: w.description?.trim() || w.prescriptionNarrative?.trim() || null,
    trainingIntent: w.trainingIntent?.trim() || null,
  }));

  const weeklyMeters = weeklyAggregate?._sum?.distance ?? 0;
  const weeklyMilesThisWeek = weeklyMeters > 0 ? weeklyMeters / METERS_PER_MILE : 0;

  const [containerMemberCount, memberRows] = await Promise.all([
    prisma.gfwm_athlete.count({
      where: { athleteId: athlete.id },
    }),
    prisma.gfwm_athlete.findMany({
      where: { athleteId: athlete.id },
      orderBy: { joinedAt: 'desc' },
      take: 6,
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
  ]);
  const containerRecentMembers = memberRows.map((r) => ({
    id: r.memberAthlete.id,
    firstName: r.memberAthlete.firstName,
    lastName: r.memberAthlete.lastName,
    photoURL: r.memberAthlete.photoURL,
    gofastHandle: r.memberAthlete.gofastHandle,
  }));

  const athleteCompanyRow = await getAthleteCompanyForAthlete(athlete.id);
  const athleteCompany = toPublicAthleteCompany(athleteCompanyRow);

  const joinableGroupTrainingRaw = await getJoinableCohortForHost(athlete.id);
  const publishedPlanRows = await listPublicPlansForAthlete(athlete.id);
  const activeSponsorship = athlete.gofastHandle?.trim()
    ? await getActiveCommitmentSnapshotForAthlete(athlete.id, now)
    : null;
  const publishedPlans = publishedPlanRows
    .map(mapPublishedPlanCard)
    .filter((p) => p.slug.length > 0);
  const joinableGroupTraining = joinableGroupTrainingRaw
    ? {
        id: joinableGroupTrainingRaw.id,
        handle: joinableGroupTrainingRaw.handle,
        cohortName: joinableGroupTrainingRaw.cohortName,
        defaultPlanStartDate: joinableGroupTrainingRaw.defaultPlanStartDate,
        currentWeekNumber: joinableGroupTrainingRaw.currentWeekNumber,
        memberCount: joinableGroupTrainingRaw.memberCount,
        race: {
          name: joinableGroupTrainingRaw.race.name,
          distanceLabel: joinableGroupTrainingRaw.race.distanceLabel,
        },
        hostFirstName: athlete.firstName,
      }
    : null;

  const nextRace = (() => {
    if (trainingSummary?.raceName && trainingSummary.raceDate) {
      const raceDate = new Date(trainingSummary.raceDate);
      if (!Number.isNaN(raceDate.getTime()) && raceDate >= now) {
        return {
          source: 'plan' as const,
          name: trainingSummary.raceName,
          raceDate: trainingSummary.raceDate,
          city: trainingSummary.raceCity,
          state: trainingSummary.raceState,
          distanceLabel: trainingSummary.raceDistanceLabel,
          planName: trainingSummary.planName,
        };
      }
    }
    if (primaryChasingGoal?.raceName && primaryChasingGoal.raceDate) {
      const raceDate = new Date(primaryChasingGoal.raceDate);
      if (!Number.isNaN(raceDate.getTime()) && raceDate >= now) {
        return {
          source: 'goal' as const,
          name: primaryChasingGoal.raceName,
          raceDate: primaryChasingGoal.raceDate,
          city: primaryChasingGoal.raceCity,
          state: primaryChasingGoal.raceState,
          distanceLabel: primaryChasingGoal.raceDistanceLabel,
          goalName: primaryChasingGoal.name,
        };
      }
    }
    const upcomingAthleteRace = athleteRaces.find((race) => new Date(race.raceDate) >= now);
    if (upcomingAthleteRace) {
      return {
        source: 'athleteRace' as const,
        name: upcomingAthleteRace.name,
        raceDate: upcomingAthleteRace.raceDate,
        city: upcomingAthleteRace.city,
        state: upcomingAthleteRace.state,
        distanceLabel: upcomingAthleteRace.distanceLabel,
        slug: upcomingAthleteRace.slug,
      };
    }
    return null;
  })();

  const publicActions = resolvePublicActions({
    gofastSlugSnapshot: segment,
    gofastHandle: athlete.gofastHandle,
    hostFirstName: athlete.firstName,
    upcomingRuns,
    publishedPlans,
    joinableGroupTraining,
    coachingPageUrl,
  });

  if (isGoFastWithMeProfile(athlete.profilePublicType)) {
    publicActions.unshift({
      label: followAthleteHeadline(athlete.firstName, athlete.gofastHandle ?? 'Athlete'),
      href: `${getGoFastAppPublicUrl().replace(/\/$/, '')}/follow/${encodeURIComponent(segment)}`,
    });
  }

  const personalStats = buildPublicPersonalStats(athlete);
  const trainingForLabel = athlete.trainingFor?.trim() || null;
  const trainingSnapshot =
    athlete.weeklyMileage != null ||
    athlete.avgWeeklyMilesSnapshot != null ||
    trainingForLabel
      ? {
          weeklyMileage: athlete.weeklyMileage ?? null,
          avgWeeklyMilesSnapshot: athlete.avgWeeklyMilesSnapshot ?? null,
          trainingFor: trainingForLabel,
        }
      : null;
  const recentRaceResults = await loadRecentRaceResults(athlete.id);
  const workWithMePublic =
    athlete.commercialProfilePublished === true &&
    athlete.openToPartnerships === true &&
    Boolean(athlete.commercialContactEmail?.trim());

  return {
    profilePublicType: athlete.profilePublicType,
    profileTier: profileTierFromPublicType(athlete.profilePublicType),
    isGoFastWithMe: true,
    isGoFastContainer: true,
    hostAthleteId: athlete.id,
    containerMemberCount,
    containerRecentMembers,
    joinableGroupTraining,
    publishedPlans,
    gofastWithMe,
    nextRace,
    coachingPageUrl,
    coachingTeaser,
    publicActions,
    athlete: athletePublic,
    trainingFor,
    athleteRaces,
    trainingSummary,
    primaryChasingGoal,
    lastRun,
    weeklyMilesThisWeek,
    signedUpRaces,
    upcomingWorkouts,
    upcomingRuns,
    trainingReflections,
    athleteTips,
    athleteRunRoutes,
    instagramMedia,
    activeSponsorship,
    athleteCompany,
    personalStats,
    trainingSnapshot,
    recentRaceResults,
    kit: [] as const,
    workWithMePublic,
  };
}

export type PublicAthletePayload = Awaited<ReturnType<typeof loadAthletePublicProfile>>;
export const loadPublicAthletePage = loadAthletePublicProfile;
