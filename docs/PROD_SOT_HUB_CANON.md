# Prod SOT + hub FK law

One product database. Hubs edit it. Public pages read it.

The old split — “this is the app” vs “this is just a public page,” each mutating a local copy then fighting over hydration — is the bug. It hid drift.

## The law

1. **Prod (gofastapp-mvp) is SOT** for anything an athlete, RSVP, map, course, run instance, or public entity page needs as a real row / FK.
2. **Race Manage and Club Manage are hubs** for race/club **meta** (identity, workflow, editorial copy, publish gates). They do not keep a second product graph.
3. Hub UI **GET/PULL and WRITE** child FKs on prod (same as shakeouts): proxy to gofastapp-mvp, no local body as truth, no later sync fight.
4. **gofast-contentpublic renders only.** **GoFastcontent** is not an entity catalog; retire overlapping tables slowly. Do not add new entity writes there.

Forbidden: local table → companypush/prodpush → public hydrates a third copy.

## Pattern (copy shakeouts)

Race Manage hub shakeouts already GET/WRITE prod `city_runs`. Courses, series bodies, and other product rows follow that pattern:

- Satellite route proxies `/api/race-hub/internal/company/{registryId}/…`
- Prod stores the row
- Public GET reads prod (brief RM fallback only while backfill catches up)

## Entity split

**Hub meta** (`racem_*` / `clubm_*`): name, slug, dates, timezone, publish flags, wizard workflow, editorial copy (post-race festival cards, info articles, arrival/expo). Affiliate stubs after a prod write are not a copy of the product row.

**Prod FKs:** `city_runs`, `race_events`, `race_announcements`, memberships/RSVPs, **`race_courses`** (+ segments/legs) with `race_registry.courseId`, `run_clubs`, `run_series`, `race_registry` (same-id with `racem_races.id`), **`runhuddle_activations`** (Run Huddle / brand activations catalog).

**Run Huddle:** One Prod activation row (`runhuddle_activations`). GSM `activation_planning` is staff calendar only; Sponsor Manage Activations desk GET-pulls Prod and proxy-writes. Brand Engage and contentpublic hydrate Prod only. See [`RUN_HUDDLE_ACTIVATIONS.md`](RUN_HUDDLE_ACTIVATIONS.md).

**Render-only:** gofast-contentpublic templates. Rewire origins; do not delete the public site. Coaching: see [COACHING_DISTRIBUTION_CANON.md](./COACHING_DISTRIBUTION_CANON.md).

**Do not expand:** Company HQ race/club catalogs as working SOT, Content Studio entity tables (courses, races, clubs, athlete link trees), Race Manage → HQ `sync-course`.

## Follow-ons (not this slice)

- Club public hydration: contentpublic `/runclub/[slug]` → prod `run_clubs`, not Company `acq_run_clubs`
- Series: Club Manage → prod `run_series`; stop HQ `build-instance`
- Content Studio: freeze entity writes; Pulse/social drafts last
