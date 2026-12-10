# Coaching distribution canon

Extends [PROD_SOT_HUB_CANON.md](./PROD_SOT_HUB_CANON.md). Coaching storefront data lives on **Prod only**; hubs and public sites are proxies or renderers.

## Source of truth

| Layer | Role |
|-------|------|
| **gofastapp-mvp (Prod)** | `athlete_coach_profiles`, `athlete_coach_programs`, `athlete_coach_offerings`, `athlete_companies`, `athlete_product_roles.COACH` |
| **coachplatform** | Human desk — Firebase Bearer proxies to Prod (`/api/athlete/coach/*`, `/api/me/athlete-company`). Publish sets `isPublished` + profile/company/athlete imagery; **does not** replace programs from platform Neon unless `programs[]` is explicitly sent on catalog publish. |
| **gofast-contentpublic** | Render-only — `GET {GOFAST_APP_API_URL}/api/athlete/coach/public/{handle}` |
| **Athlete app + coaches host** | Same paths `/find-coaches`, `/coaching/{handle}`; layout differs by host |

Public route key is **`gofastHandle`** (universal athlete). Company is hydrated on cards and landings; it is **not** the discovery index slug.

## Write path

1. Coach edits storefront on platform → Prod CRUD via storefront proxies.
2. **Publish** → `POST /api/coach/catalog/publish` with profile, athlete, optional `company`, `isPublished: true`. Programs on Prod are unchanged when `programs` is omitted.
3. `athlete_companies` upserts when `company` or `profile.companyName` is present on publish.

Training-engine `coaches.companyId` (GoFast tenant) is unrelated to public brand; marketing company = `athlete_companies` + `profile.companyName`.

## Read path (public, no auth)

| Endpoint | Use |
|----------|-----|
| `GET /api/athlete/coach/discover` | Human-first cards: specialties, `companyLine`, `landingPath` |
| `GET /api/athlete/coach/public/[handle]` | Storefront landing: programs, offerings, `company`, `runnerPageUrl` |

Never branch published catalog on `athleteId` or login state.

## Doors (two layouts, one URL pattern)

| Host | Layout | Paths |
|------|--------|-------|
| `coaches.gofastcrushgoals.com` (see `COACHES_PUBLIC_HOSTS`) | `CoachingPublicShell` | `/` → `/find-coaches`, `/coaching/{handle}` |
| Core athlete app (`pr.*`, prod app) | `AthleteAppShell` via `(coaching-public)` route group | Same paths; **Find Coaches** in sidebar + mobile **More** |

Share links: `coachPublicLandingUrl(handle)` → `{NEXT_PUBLIC_COACHES_PUBLIC_URL}/coaching/{handle}` when set, else app public URL.

## Three UX surfaces

1. **Discover** (`/find-coaches`) — human photo/name, specialties, short company line.
2. **Storefront** (`/coaching/{handle}`) — company branding, programs, pricing, compact “your coach” block, link to runner page.
3. **Human** (`/runner/{handle}` on contentpublic) — GoFast With Me story; `coachingPageUrl` points at storefront by handle.

## Env (document only; set on Vercel by operator)

- `COACHES_PUBLIC_HOSTS` — comma-separated hosts for public coaching door (default includes `coaches.gofastcrushgoals.com`).
- `NEXT_PUBLIC_COACHES_PUBLIC_URL` — absolute base for share links and teasers (often same MVP deploy as coaches host).

## Verification (GoFast Endurance)

Smoke on pr/prod:

```bash
curl -sS "$APP/api/athlete/coach/discover?limit=5" | jq '.coaches[] | {handle, companyLine, landingPath}'
curl -sS "$APP/api/athlete/coach/public/ENDURANCE_HANDLE" | jq '{handle, company, programs: (.programs|length)}'
```

Replace `ENDURANCE_HANDLE` with the published coach `gofastHandle`. Card should show company line; public payload should include `company` and active offerings.

See also [MVP1_PROFILE_CANON.md](./MVP1_PROFILE_CANON.md) for handle rules.