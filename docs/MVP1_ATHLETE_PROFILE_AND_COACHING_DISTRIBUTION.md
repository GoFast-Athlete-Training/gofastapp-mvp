# MVP1 — Athlete Profile Realignment & Coaching Distribution

**Date:** 2026-12-08  
**Scope:** Three objectives only — unified public profile, profile → coach storefront, Training coaching discovery.  
**Canon:** [MVP1_PROFILE_CANON.md](./MVP1_PROFILE_CANON.md)  
**Deferred social/CMS:** [GOFASTWITHME_CONCEPT_CANON.md](./GOFASTWITHME_CONCEPT_CANON.md) (studio/CMS priorities)  
**Coach identity:** [coachplatform/docs/COACH_IDENTITY_ARC.md](../../coachplatform/docs/COACH_IDENTITY_ARC.md)

---

## Executive summary

| Objective | Status after this pass |
|-----------|------------------------|
| **1. Unified athlete profile** | Public hydrate remains SOT; UX/copy reframed; content builder de-emphasized; GoFast Links unchanged |
| **2. Profile → coaching storefront** | `coachStorefrontAvailable` gates `coachingPageUrl` + `coachingTeaser`; runner UI surfaces coaching CTA |
| **3. Training coaching pipe** | `GET /api/athlete/coach/discover` + Training setup card linking to `/coach/{handle}` |

---

## Follow (first-class)

- **Action:** `POST /api/follow/{handle}` → upsert `gfwm_athlete` (`athleteId` host, `memberAthleteId` follower).
- **Chatter:** `canAccessGfwmHostContent` (host or `gfwm_athlete` row) on `/api/athlete/public/{handle}/community/chatter`.
- **Not:** training-plan enrollment; not run RSVP (GoRun remains separate).
- **Public read:** `GET /api/athlete/public/{handle}/community` works without follow; follower unlocks participation + chatter.

---

## Implementation inventory

### Public profile hydrate

| Piece | Location |
|-------|----------|
| Loader | `lib/server/load-public-athlete-page.ts` |
| API | `GET /api/athlete/public/[handle]` |
| Public render | gofast-contentpublic `/runner/{handle}` |
| Legacy redirect | Prod `/u/[handle]` → runner host |

### Coaching storefront (Prod canonical)

| Entity | Role |
|--------|------|
| `athlete_coach_profiles` | `isPublished`, discovery URL, bios |
| `athlete_coach_programs` | Active programs |
| `athlete_coach_offerings` | Active offerings |
| Designation | `athlete_product_roles.COACH` or legacy `Athlete.isCoach` via `athleteHasCoachDesignation` |
| Public page | contentpublic `/coach/{handle]` → `GET /api/athlete/coach/public/[handle]` |
| Coach Platform | Proxies `/api/athlete/coach/*`, publish via `/api/coach/catalog/publish` |

**Do not** use `gofast_with_me.creatorType` for coaching visibility.

### Training (separate lanes)

| Lane | What |
|------|------|
| Catalogue presets | `prodPresets` in training-setup — GoFast training levels, not human storefront |
| Human coaches | `GET /api/athlete/coach/discover` — published storefronts with offerings |
| Coach-managed training | `coach_client_athletes` + prescribe (coach-initiated roster) |

### Owner surfaces

| Surface | Path |
|---------|------|
| Profile | `/profile` |
| Share hub | `/profile/share` |
| Content builder (advanced) | `/gofast-contentbuilder` |
| GoFast Links (external) | `/links` |
| Manage Community | `/community/hub` → `/u/{handle}/community` |

### Mobile drift

GoFast-mobile still mounts `app/athlete/[handle]/index.tsx` (GWM door) and `hub.tsx`. MVP1: prefer opening web runner URL (`/runner/{handle}` on content host); full native parity deferred.

---

## Gaps addressed in this pass

1. Coaching invisible on runner landing preview → coaching section + `publicActions` wired.
2. `athleteHasPublishedCoachPage` allowed empty storefront → `coachStorefrontAvailable` requires active offering.
3. creatorType settings in athlete app → removed from settings MVP1 surfaces.
4. No training discovery API → `discover-published-coaches.ts` + route.
5. Doc drift `gofast_container_memberships` → `gfwm_athlete` in follow bridge doc.

---

## Execution sequence (completed order)

1. `MVP1_PROFILE_CANON.md` + GWM concept banner  
2. `coachStorefrontAvailable` + `coachingTeaser` on public hydrate  
3. contentpublic runner preview coaching block  
4. Hide creator type in settings  
5. Profile/share/sidebar copy — public profile framing  
6. `GET /api/athlete/coach/discover`  
7. Training setup “Coach support” card  
8. Mobile note (this doc)

---

## Risks (no destructive changes in MVP1)

- **`gofast_with_me` table retained** — slug bridge until handle-only resolution is a named migration.
- **Publish replaces programs** on catalog publish — operators should know.
- **Coach proxy auth** — platform Bearer must resolve same Prod `athleteId`.
- **Do not** drop content/community code — deferred canon only.

---

## Out of scope

Marketplace checkout, coach directory DB, hardcoded coach cards, schema drops on `gofast_with_me`, Instagram/Strava parity, mondo studio revival.