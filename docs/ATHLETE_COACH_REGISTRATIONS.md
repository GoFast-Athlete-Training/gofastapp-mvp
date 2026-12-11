# Adult coach registrations (Prod)

Junction canon for individual coaches (coachplatform + gofastapp-mvp):

- **`athlete_coach_registrations`** — assembler / sell surface (RunTogether `run_program_registrations` lesson).
- **`athlete_coach_registration_memberships`** — cohort seat after join or pay.
- **`athlete_training_payments`** — Stripe/checkout rows; many payments may attach to one membership.

No `registration_successes` table — success is an event, not prod canon for adult coach.

## Forks

| Fork | Setup input | Registration row |
|------|-------------|------------------|
| Enduring | `athlete_coach_programs` + `athlete_coach_offerings` | `forkKind = ENDURING`, optional source FKs |
| Race-specific | Race registry + cohort fields | `forkKind = RACE_SPECIFIC`, `raceRegistryId` |

## APIs (stub)

- `GET` / `POST` `/api/athlete/coach/registrations` — coach athlete Bearer only.

Follow-on: public slug checkout, membership activation from Stripe webhooks, roster reads active memberships only.