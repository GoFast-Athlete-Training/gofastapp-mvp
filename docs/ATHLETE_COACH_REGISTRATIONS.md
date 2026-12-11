# Adult coach registrations (Prod)

Junction canon for individual coaches (coachplatform + gofastapp-mvp):

- **`athlete_coach_registrations`** — assembler / sell surface (RunTogether `run_program_registrations` lesson).
- **`athlete_coach_registration_memberships`** — cohort seat after join or pay.
- **`athlete_training_payments`** — Stripe/checkout rows; many payments may attach to one membership.

No `registration_successes` table — success is an event, not prod canon for adult coach.

## Stripe

Coach payout destination is **Prod `Athlete.stripeConnectAccountId`** (Express + embedded Account Sessions). Coach Platform `/dashboard/settings/payouts` proxies `GET/POST /api/athlete/me/payouts` with Firebase Bearer + `x-athlete-id`. Do not create a second Connect account on platform `coaches`.

Paid join is a **destination charge**: Checkout `transfer_data.destination` = coach athlete Connect account, `application_fee_amount` from `COACH_TRAINING_PLATFORM_FEE_BPS` (default 500 = 5%). Metadata `type=athlete_coach_training`. Webhook `checkout.session.completed` on `/api/stripe/webhook` marks `athlete_training_payments` SUCCEEDED and membership PAID.

## Forks

| Fork | Setup input | Registration row |
|------|-------------|------------------|
| Enduring | `athlete_coach_programs` + `athlete_coach_offerings` | `forkKind = ENDURING`, optional source FKs |
| Race-specific | Race registry + cohort fields | `forkKind = RACE_SPECIFIC`, `raceRegistryId` |

## APIs

- `GET` / `POST` `/api/athlete/coach/registrations` — coach athlete Bearer only (list / create).
- `GET` `/api/athlete/coach/registrations/[id]` — public OPEN snapshot.
- `POST` `/api/athlete/coach/registrations/[id]/checkout` — paying athlete Bearer + `x-athlete-id`; returns Stripe Checkout URL.
- Athlete UI: `/coach-checkout/[registrationId]`.
