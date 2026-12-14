# Athlete profile field map

All scalar attributes live on **`Athlete`**. Public surfaces use **projections** — not every column appears on every UI.

## Gate + URL

| Field | Notes |
|-------|--------|
| `gofastHandle` | Public URL segment `/{handle}` — only canon slug for GWM |
| `isGoFastWithMe` | `false` → slim profile; `true` → full GWM hydrate (never 404 for opted-out alone) |
| `profileDiscoverability` | `PRIVATE` (default) or `PUBLIC` — **Find Athletes** only; direct links and run click-through unchanged |

---

## 1. Athlete Profile (public GoFast With Me)

Rendered on runner landing via `loadAthletePublicProfile` — identity, kit, stats, races/training hydrate.

**Identity:** `tagline`, `aboutMe`, `whyIRun`, `coverPhotoUrl`; reuse `firstName`, `lastName`, `photoURL`, `myBestRunPhotoURL`, `city`, `state`, `gofastHandle`, `primarySport`, `instagramUsername`, `instagram`.

**My Kit (`String?`):** `dailyTrainingShoes`, `speedTrainingShoes`, `racingShoes`, `runningWatch`, `runningApparel`, `gels`, `hydration`, `nutrition`, `recoveryGear`, `favoritePreRaceMeal`, `favoritePostRunFood`, `favoritePlaceToRun`, `dreamRace`.

**My Stats:** counts + `athleticAccomplishments`; PR ints in **seconds**; `weeklyMileage`, `avgWeeklyMilesSnapshot`; `fiveKPace`, `thresholdPace`, long-run capability fields.

**Races:** `athlete_races` (claimed snapshots from `race_registry`).

**Selects:** `athletePublicSlimSelect`, `athletePublicIdentitySelect`, `athletePublicKitSelect`, `athletePublicStatsSelect` in `lib/athlete-profile/selects.ts`.

---

## 2. Athlete Brand Engage Stats & Info (advertiser platform)

**Not** on the public GoFast With Me landing. Lightweight brand-discovery scalars:

| Field |
|-------|
| `instagramFollowers` |
| `audiencePositioning` |
| `managementCompany` |
| `commercialContactName` |
| `commercialContactEmail` |
| `openToPartnerships` |

**Dormant (columns remain; no MVP ingest/UI):** `instagramEngagementRate`, `instagramAverageReach`, `audienceAgeDistribution`, `audienceGenderDistribution`, `audienceGeography`, `audienceInterests`, legacy `commercialProfilePublished` gate for old `commercialProfileForAthlete` JSON.

---

## 3. Athlete Positioning Insights (internal + advertiser evaluation)

Strategic alignment copy — scalars only. **Out of scope:** `suggestedPositioning`, `validatedPositioning`.

| Field | Notes |
|-------|--------|
| `brandPositioning` | Market-facing brand line (distinct from public `tagline` when both set) |
| `expressedPositioning` | How they position themselves |
| `expressedValues` | Values they stand for |
| `marketValuePositioning` | Commercial value narrative |

**Overlap rule:** `tagline` = public door opener on Profile; `brandPositioning` / `expressedPositioning` serve brand-matching, not the runner landing hero.

---

## Creator Landing

Table `creator_landing` — studio bins only; optional overlay, not required for public spine.