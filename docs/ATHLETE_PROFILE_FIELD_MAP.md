# Athlete profile field map (spine lock)

All scalar profile attributes live on **`Athlete`**. See mondo plan for product rules (`isGoFastWithMe`, slim vs full public GET).

## Gate + slug

| Field | Notes |
|-------|--------|
| `isGoFastWithMe` | Renamed from `isGoFastContainer` |
| `publicSlug` | Vanity URL segment when ≠ handle |

## Public identity (add unless reuse)

`tagline`, `aboutMe`, `whyIRun`, `coverPhotoUrl` — reuse `firstName`, `lastName`, `photoURL`, `city`, `state`, `gofastHandle`; Instagram via `instagramUsername` / `instagram` in DTO.

## My Kit (`String?`)

`dailyTrainingShoes`, `speedTrainingShoes`, `racingShoes`, `runningWatch`, `runningApparel`, `gels`, `hydration`, `nutrition`, `recoveryGear`, `favoritePreRaceMeal`, `favoritePostRunFood`, `favoritePlaceToRun`, `dreamRace`

## My Stats

Counts + `athleticAccomplishments`; PR ints in **seconds** (`milePR`, `fiveKPR`, `tenKPR`, `halfMarathonPR`, `marathonPR`). Reuse `weeklyMileage`, `avgWeeklyMilesSnapshot`. Training-derived paces stay on `fiveKPace` / `thresholdPace`.

## Commercial (brand when `commercialProfilePublished`)

Demographics: `ageRange`, `geographicMarket`, `occupation` (+ reuse `gender`, `birthday`). Reach: `instagramFollowers`, `instagramEngagementRate`, `instagramAverageReach`. Audience JSON fields + `audiencePositioning`. `validatedPositioning`. Representation: `openToPartnerships`, `managementCompany`, `commercialContactName`, `commercialContactEmail`.

## Private (owner API only)

`expressedPositioning`, `marketValuePositioning`, `suggestedPositioning`

## Creator Landing

Table `creator_landing` (renamed from `gofast_with_me`) — studio bins only; not required for public spine.