# GoFast With Me — what it is today (landing audit)

**Date:** 2026-12-13  
**Audience:** Product / landing + sponsorship CTA planning  
**Canon:** [MVP1_PROFILE_CANON.md](./MVP1_PROFILE_CANON.md), [GOFASTWITHME_CONCEPT_CANON.md](./GOFASTWITHME_CONCEPT_CANON.md), [BRAND_PARTNERSHIPS.md](./BRAND_PARTNERSHIPS.md)

---

## TL;DR

| Then (concept) | Now (MVP1) |
|----------------|------------|
| Standalone “GoFast With Me” product with Studio/CMS as P0 | **Unified athlete public profile** — `Athlete` + `gofastHandle` is identity; `gofast_with_me` is optional copy/photo overlay |
| Door on app `/u/{handle}` | **Canonical door on runner host** `https://runner.gofastcrushgoals.com/{handle}` (contentpublic); app `/u/{handle}` **redirects** there |
| Rich CMS landing (tips, routes, story widgets) | **Slim “link-in-bio” landing** on runner host: bio, goal, next workout/run, coaching teaser, chatter link |
| Community as co-equal product surface | Community stays on **app host** `/u/{handle}/community` (hub tabs, follow, chatter) |
| Brand $ on profile | **`activeSponsorship` hydrated in API** but **not rendered** on runner landing today; brand buys via **advertising platform → inventory API**, not a public “Sponsor me” button |

---

## What “GoFast With Me” names in code

1. **Product label** — athlete-facing copy (“GoFast With Me”, “Your public link”, Studio bins in mobile/web).
2. **`gofast_with_me` table (Prod)** — per-athlete public page overlay: slug snapshot, welcome/bio fields, hero photo + focus, optional runner story fields. Auto-created when a public page is first loaded if missing.
3. **Public render stack** — not a separate app; **gofast-contentpublic** runner routes + **gofastapp-mvp** hydrate API.

Mental model (MVP1):

> **Athlete + handle** = who. **Runner landing** = stranger door. **Community on app** = ongoing relationship. **GWM row** = optional marketing copy on top of profile data.

---

## URL map

| Surface | Host | Path | Notes |
|---------|------|------|--------|
| **Public landing (door)** | `runner.gofastcrushgoals.com` (env: `NEXT_PUBLIC_RUNNER_PHOTO_URL`) | `/{handle}` | Middleware rewrites `/{handle}` → `/runner/{handle}` |
| Landing subpages | Same | `/{handle}/story`, `/runs`, `/reflections`, `/thoughts`, … | CMS/deferred content; story uses `gofast_with_me.runnerStory*` |
| **Community hub** | GoFast app (prod) | `/u/{handle}/community` | Follow, feed, runs, people, chatter — not on runner host |
| **Legacy door** | GoFast app | `/u/{handle}` | 302/redirect → runner landing URL |
| **Coaching storefront** | contentpublic + coaches host | `/coaching/{handle}` | Gated by `coachStorefrontAvailable` |
| **GoFast Links** | athletelinks host | separate tree | Instagram-style link page; not merged into runner layout |
| **Marketing explainers** | GoFastLanding (static) | `gofast-with-me.html`, athlete-program-* | Acquisition narrative, not live athlete pages |
| **Demos** | contentpublic | demo handles + `/athleteengagement/*` | Sample athletes (Alex / Maya) |

Share links athletes copy from the app resolve to **runner landing** via `athletePublicLandingUrl()` → `runnerPublicLandingUrl()`.

---

## Data flow (live athlete page)

```text
Browser  GET runner.gofastcrushgoals.com/{handle}
    → contentpublic app/runner/[handle]/page.tsx
    → GET /api/runner/by-handle/{handle}  (contentpublic BFF)
    → GET {GOFAST_APP_API_URL}/api/athlete/public/{handle}  (Prod)
    → loadPublicAthletePage(handle)  (single loader)
    → JSON → GoFastWithMeLanding + GoFastWithMeLandingPreview
```

**Loader:** `gofastapp-mvp/lib/server/load-public-athlete-page.ts`  
**API:** `GET /api/athlete/public/[handle]`  
**UI:** `gofast-contentpublic/components/runner/GoFastWithMeLanding.tsx` (+ `GoFastWithMeLandingPreview.tsx`)

---

## What the landing renders (sections)

**Shell (`GoFastWithMeLanding`)**

- Sky gradient header: avatar, display name, `@handle`, city/state, primary sport
- Optional **feature photo** from `gofast_with_me.gofastWithMePhotoUrl` (fallback `myBestRunPhotoURL`; not profile avatar in hero frame)
- Footer: “Powered by GoFast”
- Follower count line when `containerMemberCount > 0`

**Preview cards (`GoFastWithMeLandingPreview`) — primary visitor content**

| Block | Source data | CTA |
|-------|-------------|-----|
| Coaching | `coachingTeaser` / `coachingPageUrl` when storefront published | “View coaching offerings” → `/coaching/{handle}` |
| Public actions | `publicActions` or `resolvePublicActions()` | “See my coaching page”, “Join my next run”, “Join this training plan”, “Join group training” → app URLs |
| Bio | `gofastWithMeBio` or `Athlete.bio` | — |
| Next race goal | `nextRace` / `trainingFor` | — |
| My next workout | `upcomingWorkouts[0]` + optional plan link | “See my plan” |
| My next group run | `upcomingRuns[0]` | RSVP → app GoRun join |
| Reflection | `trainingReflections[0]` | Subpage link |
| Chatter | — | “Open Chatter” → app `/u/{handle}/community#chatter` |

**Not on MVP1 runner preview (hydrated in API but unused in contentpublic UI)**

- `athleteTips`, `athleteRunRoutes`, `featuredRoutes`, welcome/achievements strips in main landing (partially deprecated vs preview-first layout)
- `activeSponsorship` (brand creative block)
- `containerMessagesPreview` (API-only extra fetch)
- Instagram media blocks

**Subpages** still exist for story, runs list, reflections, thoughts — aimed at deeper CMS content; MVP1 de-emphasizes requiring them for a “complete” profile.

---

## Owner / athlete surfaces (app)

| Job | Where |
|-----|--------|
| Set handle, bio, photo | Profile / athlete edit |
| GWM intro (slug, welcome, GWM bio, hero photo) | `GET/PATCH /api/me/gofast-with-me` |
| Share public link | `/profile/share` (share hub cards → runner URL) |
| Manage community | `/community/hub` → app community |
| Advanced content builder | `/gofast-contentbuilder` (deferred P0) |
| Studio / payouts (legacy bins) | Web components under `components/gofast-with-me/*`; mobile `GoFast-mobile` GWM studio screens — deferred per MVP1 |
| Sponsorship earnings | `GoFastWithMePayoutsPanel` + `GET /api/athlete/me/sponsorships`, Stripe Connect |

Company **readiness** (internal): `GET /api/company/users/[id]/gofast-with-me-readiness`.

---

## Community (separate from landing)

- **Route:** `gofastapp-mvp/app/u/[handle]/community` → `AthleteCommunityView`
- **Public read** of hub content without follow; **follow** (`POST /api/follow/{handle}`) → `gfwm_athlete` for chatter participation
- Hub tabs: feed, runs, people, chatter (see `athlete-community-routes.ts`)
- Landing intentionally **teases** chatter with a deep link; full hub stays in-app

---

## Brand partnerships vs “Sponsor me” CTA

### What exists

| Piece | Role |
|-------|------|
| `sponsorship_candidates` | Eligible athlete inventory (`GFA-…` code, slug, stats) |
| `sponsor_commitments` | Paid partnership runtime + Stripe |
| `GET /api/sponsorship/candidates` | Public list for **brand** marketplace |
| `GET /api/sponsorship/candidates/[code]` | Lookup by code (Company / brand checkout) |
| `activeSponsorship` on public hydrate | Active paid commitment snapshot (brand name, logo, creative, CTA URL) |
| `ProfileContainerSponsorshipBlock` | UI: brand logo + creative + “Learn more” |
| Brand buyer UX | **gf-advertisingplatform** / **GoFastSponsorManage** → Prod candidate APIs |

### What does **not** exist today

- No **“Sponsor me”** button on runner landing or community for fans/brands clicking from the athlete page
- `ProfileContainerSponsorshipSlot` is **not mounted** anywhere in app or contentpublic — sponsorship creative is **API-ready, UI-unwired**
- Sponsorship is **brand-initiated** through partnerships inventory, not athlete-published checkout on the landing page

### Eligibility notes

- `ensureSponsorshipCandidateForAthlete` requires a public handle; presentation fields sync from athlete + GWM slug snapshot
- `Athlete.isGoFastContainer` still referenced for pause/eligibility in docs; follow/publish paths may auto-enable container flag (legacy bridge)

---

## Options for a “Sponsor me” CTA (landing)

**Clarify audience first** — the stack supports two different intents:

1. **Brands (money)** — route to partnership checkout  
   - Needs: athlete `sponsorship_candidates.code` or deep link into advertising platform with `?candidate=GFA-…`  
   - Small landing change: expose link when candidate `ELIGIBLE` (new field on public API or reuse candidate lookup by handle)  
   - Copy: “Partner with me” / “Sponsor this athlete” → brand platform  

2. **Fans (relationship)** — already covered  
   - “Open Chatter” / follow flows — not sponsorship  

3. **Active sponsor display (post-purchase)** — wire existing payload  
   - Add `activeSponsorship` to `GoFastWithMeLandingPreview` using `ProfileContainerSponsorshipBlock` (port component or duplicate in contentpublic)  
   - Shows **current** brand partner, not a recruit CTA  

**Minimal engineering path for brand CTA**

1. Extend `loadPublicAthletePage` (or public API) with optional `sponsorshipCandidateCode` when status is `ELIGIBLE` (no secrets — code is already public inventory key).  
2. Render button on runner preview → advertising platform URL pattern (confirm env: brand app base + candidate code).  
3. Separately wire `activeSponsorship` for active commitments.  

**Out of scope without new product** — fan “tip jar” or athlete-defined sponsorship tiers on the landing page (not in current commitment model).

---

## Related repos (quick index)

| Repo | Role |
|------|------|
| **gofastapp-mvp** | Schema, hydrate loader, community, follow, sponsorship, `/api/me/gofast-with-me` |
| **gofast-contentpublic** | Runner host UI, demos, BFF `/api/runner/by-handle` |
| **GoFast-mobile** | Native GWM door/hub (drift: prefer web runner URL for MVP1) |
| **GoFastLanding** | Static marketing for amateur athlete program |
| **gf-advertisingplatform** | Brand buyer → candidate list |
| **appmanagement** | Acquisition filter `productPathway=GOFAST_WITH_ME` → prospects desk |

---

## Doc drift watchlist

- [GOFASTWITHME_CONCEPT_CANON.md](./GOFASTWITHME_CONCEPT_CANON.md) — Studio/CMS P0 loops; marked deferred but code remains broad  
- [BRAND_PARTNERSHIPS.md](./BRAND_PARTNERSHIPS.md) — says public pages render `activeSponsorship`; **implementation gap** as of this audit  
- `gofast_with_me.creatorType` / coach specialty — **retired** for coaching identity; use `athlete_coach_*` storefront instead