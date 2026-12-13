# MVP1 — Athlete public profile canon

**Supersedes** day-to-day UX priorities in [GOFASTWITHME_CONCEPT_CANON.md](./GOFASTWITHME_CONCEPT_CANON.md) for studio/CMS; that doc remains reference for deferred capabilities.

---

## Mental model

1. **`Athlete` + `gofastHandle`** is the canonical public human identity in Prod.
2. **Public profile** hydrates from product usage: goal/training for, public plan, hosted runs, follow relationships, optional coaching storefront, GoFast Links (separate URL).
3. **`Athlete` spine** holds public identity, kit, stats; **`isGoFastWithMe`** gates full hydrate + follow. **`creator_landing`** is optional Studio copy — see [CREATOR_LANDING_FUTURE.md](./CREATOR_LANDING_FUTURE.md).
4. **Follow** seeds `gfwm_athlete` and unlocks **Chatter** — first-class, free, not plan enrollment.
5. **GoFast Links** (`athlete_link_trees`) stays external distribution (e.g. Instagram bio). Not merged into profile layout.

---

## MVP1 active surfaces

| Visitor | Owner |
|---------|-------|
| Runner host `/runner/{handle}` | `/profile`, `/profile/share` |
| `/coaching/{handle}` (app + coaches host); contentpublic `/coaching/{handle}` | Coach Platform → Prod `athlete_coach_*` — see [COACHING_DISTRIBUTION_CANON.md](./COACHING_DISTRIBUTION_CANON.md) |
| Slim or full `/runner/{slug}` via `isGoFastWithMe` | `GET/PATCH /api/me/profile` |
| `/u/{handle}/community` (app) when `isGoFastWithMe` | GoFast With Me (web) nav |
| athletelinks host | `/links` |

Primary CTAs on public profile: **Follow**, join run, view plan, **Get coached** (if storefront available).

---

## Coaching visibility rules

Show coaching path only when **all** hold:

- `athleteHasCoachDesignation(athleteId)`
- `athlete_coach_profiles.isPublished`
- At least one `athlete_coach_programs.isActive` with ≥1 `athlete_coach_offerings.isActive`

Implementation: `coachStorefrontAvailable` in `lib/athlete-coach/`.

**Never** use `gofast_with_me.creatorType` or storefront copy to imply coaching.

---

## Training coaching discovery

Proposition: build plan with GoFast; optionally find a human coach for guidance.

- Discovery reads **only** canonical `athlete_coach_*` via `GET /api/athlete/coach/discover`.
- Engagement: `discoveryCallUrl` or `/coaching/{handle}` (in-app **Find Coaches** at `/find-coaches`) — no checkout in MVP1.
- **Catalog presets** in training-setup are GoFast levels — label distinctly from human coaches.

Transition to coach-managed training: coach adds athlete via `coach_client_athletes` (coach platform roster) — documented, not self-serve checkout in MVP1.

---

## Deferred (keep code, not MVP1 priorities)

Document only — do not delete:

- Content builder: story, reflections, think pieces, routes
- Legacy studio panels (member management, runs studio)
- Container feed topics beyond chatter priority (updates, tips topic on messages)
- Payouts, Instagram hydration polish, runner story subpage as required setup
- Mobile native GWM studio screens

---

## Related

- [MVP1_ATHLETE_PROFILE_AND_COACHING_DISTRIBUTION.md](./MVP1_ATHLETE_PROFILE_AND_COACHING_DISTRIBUTION.md) — audit & sequence
- [GOFASTWITHME_FOLLOW_BRIDGE.md](./GOFASTWITHME_FOLLOW_BRIDGE.md) — follow → `gfwm_athlete`
- [coachplatform/docs/COACH_IDENTITY_ARC.md](../../coachplatform/docs/COACH_IDENTITY_ARC.md)