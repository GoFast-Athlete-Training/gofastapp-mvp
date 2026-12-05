# Scheduling time canon (city runs and shakeouts)

Human-readable reference for civil scheduling, the Oct 2025 “run already happened” ghost, and how **three different clocks** interact in the athlete app.

Agent rule (short): [`.cursor/rules/scheduling-time-canon.mdc`](../.cursor/rules/scheduling-time-canon.mdc).

## Why this exists

**Symptom (Oct 2025):** Staff listed a shakeout as upcoming; the product showed it as already past.

**Root cause:** We stored or derived the **wrong civil day** — `city_runs.date` as a `DateTime` anchor, `startsAt` UTC instants, ISO slicing, and UTC-noon stampers. The bug was not “dumb past logic”; it was **wrong day** (and missing honest local time + zone for lifecycle).

**Direction (Dec 2025 civil migration):** Persist:

1. **`runDay`** — civil `YYYY-MM-DD` string  
2. **Local start / check-in fields** — stored as entered  
3. **`timezone`** — explicit canonical IANA on the row when lifecycle needs it  

Do **not** store UTC event instants (`startsAt`) or derive `runDay` from `Date`, ISO strings, or timezone conversion.

Migration: `prisma/migrations/20261204231500_city_runs_civil_schedule`.

## Scheduling tuple

| Piece | Rule |
|-------|------|
| Day | `runDay`; CSV column `date` → prod `runDay`; API may also accept `calendarDateKey` / `date` aliases on write |
| Times | Local `checkInTime*` / `startTime*` strings and hour/minute/period columns |
| Zone | `city_runs.timezone` — seeded from `race_registry.timezone` on shakeout create when present; staff may override in editor; bulk CSV has **no** timezone column |
| Never | `startsAt`, UTC instants, inferring IANA from city/GPS/device locale |

Compare and filter with lexical `runDay` and civil `YYYY-MM-DD` arithmetic (`runDay >= from`, `runDay < to`).

Core lifecycle clock: [`lib/city-run-clock.ts`](../lib/city-run-clock.ts).

## Shakeout ingest (Race Manage → prod)

- Bulk body: [`gf-racemanage/lib/shakeout-bulk-create.ts`](../../gf-racemanage/lib/shakeout-bulk-create.ts) sends `runDay` plus legacy aliases.  
- Prod create: [`app/api/race-hub/internal/company/[companyRaceId]/shakeouts/route.ts`](../app/api/race-hub/internal/company/[companyRaceId]/shakeouts/route.ts) resolves civil day from aliases and seeds `timezone` from race meta or staff body.  
- Draft create is allowed when race meta timezone is missing; **publish** requires valid IANA on the shakeout row.  
- CSV contract: [`gf-racemanage/docs/SHAKEOUT_BULK_CSV.md`](../../gf-racemanage/docs/SHAKEOUT_BULK_CSV.md).

## Three “today” clocks (do not mix)

| Clock | Where | Purpose |
|-------|--------|---------|
| **Run IANA + `runDay` + local start** | Server; child `city_runs.timezone` preferred, then `race_registry.timezone` | Live vs past, check-in, post-run CTA, RSVP timing |
| **`localTodayKey()`** | Phone browser — [`lib/training/plan-utils.ts`](../lib/training/plan-utils.ts) | Device calendar for “today’s plan card” ([`fetch-today-plan-day-client.ts`](../lib/training/fetch-today-plan-day-client.ts)) |
| **`productTodayKey()`** | [`lib/plan-calendar-day.ts`](../lib/plan-calendar-day.ts) | Product batch boundaries (e.g. reminders) — **America/New_York** imprint; separate design thread |

**Server nuance:** [`GET /api/me/runner`](../app/api/me/runner/route.ts) accepts optional `?todayKey=` from the client. Without it, `localTodayKey()` uses the **server** locale (often UTC on Vercel), not the phone.

## Lifecycle: day vs moment on that day

- **Day** (`runDay`) fixes the evening ghost (wrong civil day in lists).  
- **Time + zone** makes “I’m at 7am meetup” vs “how’d the run go?” honest: live at start, past after start + [`RUN_PAST_BUFFER_MS`](../lib/city-run-clock.ts), post-run window in zone.  
- **Planned training:** `planned_workouts` use civil `dateKey` / `planDay`; agenda merge in [`lib/runner/runner-agenda.ts`](../lib/runner/runner-agenda.ts) (`dateKey` for runs = `runDay`).

## Out of scope (backlog)

- Unifying notification crons and morning Eastern batches with per-athlete vs per-run timezone policy.  
- Product-wide “time aware” UX beyond city-run tuple stability.