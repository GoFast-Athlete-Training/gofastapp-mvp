/** Group flat Athlete owner select into three product surfaces (DB stays flat). */

import { isGoFastWithMeProfile } from '@/lib/athlete-profile/public-profile-type';
import type { AthletePublicProfileType } from '@prisma/client';

type Row = Record<string, unknown>;

export function groupOwnerProfileSections(row: Row) {
  const profilePublicType =
    (row.profilePublicType as AthletePublicProfileType | undefined) ?? 'STANDARD';
  const profile = {
    id: row.id,
    gofastHandle: row.gofastHandle,
    publicSlug: row.publicSlug,
    profilePublicType,
    isGoFastWithMe: isGoFastWithMeProfile(profilePublicType),
    firstName: row.firstName,
    lastName: row.lastName,
    photoURL: row.photoURL,
    myBestRunPhotoURL: row.myBestRunPhotoURL,
    city: row.city,
    state: row.state,
    primarySport: row.primarySport,
    bio: row.bio,
    aboutMe: row.aboutMe,
    tagline: row.tagline,
    whyIRun: row.whyIRun,
    coverPhotoUrl: row.coverPhotoUrl,
    instagramUsername: row.instagramUsername,
    instagram: row.instagram,
    dailyTrainingShoes: row.dailyTrainingShoes,
    speedTrainingShoes: row.speedTrainingShoes,
    racingShoes: row.racingShoes,
    runningWatch: row.runningWatch,
    runningApparel: row.runningApparel,
    gels: row.gels,
    hydration: row.hydration,
    nutrition: row.nutrition,
    recoveryGear: row.recoveryGear,
    favoritePreRaceMeal: row.favoritePreRaceMeal,
    favoritePostRunFood: row.favoritePostRunFood,
    favoritePlaceToRun: row.favoritePlaceToRun,
    dreamRace: row.dreamRace,
    halfMarathonsCompleted: row.halfMarathonsCompleted,
    marathonsCompleted: row.marathonsCompleted,
    ultrasCompleted: row.ultrasCompleted,
    bostonMarathonsCompleted: row.bostonMarathonsCompleted,
    longestRaceCompleted: row.longestRaceCompleted,
    yearsRunning: row.yearsRunning,
    milePR: row.milePR,
    fiveKPR: row.fiveKPR,
    tenKPR: row.tenKPR,
    halfMarathonPR: row.halfMarathonPR,
    marathonPR: row.marathonPR,
    athleticAccomplishments: row.athleticAccomplishments,
    weeklyMileage: row.weeklyMileage,
    avgWeeklyMilesSnapshot: row.avgWeeklyMilesSnapshot,
    fiveKPace: row.fiveKPace,
    thresholdPace: row.thresholdPace,
    longRunCapabilityMiles: row.longRunCapabilityMiles,
    longRunCapabilityPaceSecPerMile: row.longRunCapabilityPaceSecPerMile,
  };

  const brandEngage = {
    instagramFollowers: row.instagramFollowers,
    audiencePositioning: row.audiencePositioning,
    managementCompany: row.managementCompany,
    commercialContactName: row.commercialContactName,
    commercialContactEmail: row.commercialContactEmail,
    openToPartnerships: row.openToPartnerships,
  };

  const positioningInsights = {
    brandPositioning: row.brandPositioning,
    expressedPositioning: row.expressedPositioning,
    expressedValues: row.expressedValues,
    marketValuePositioning: row.marketValuePositioning,
  };

  return { profile, brandEngage, positioningInsights };
}