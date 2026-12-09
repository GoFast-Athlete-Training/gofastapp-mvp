# GoFast Rewards canon (MVP)

Working name: **gofastrewards** — wallet = points, not crypto.

## Two repos

| Layer | Repo | Owns |
|-------|------|------|
| **Wallet + transactions** | `gofastapp-mvp` (prod) | `athlete_points_wallets`, `athlete_points_transactions`, `balancePoints`, award/redeem execution |
| **Config** | `appmanagement` | `product_events.pointsAmount`, `points_program_config.usdCentsPerPoint` |

Prod **never** derives balance from `COUNT(rsvps)` on read. Earn = **ledger CREDIT** at action time with idempotent `reference`.

## Frozen / parked lanes

- **Brand sponsorship** (`sponsor_commitment_*`, Stripe Connect): unchanged; does not post to rewards ledger.
- **Ambassador credits**: parked; separate from gofastrewards.

## Earn flow

1. Operator sets `pointsAmount` on `product_events` in App Management (slug e.g. `athlete.created`).
2. Prod handler runs user action → `awardPointsForEvent({ companyId, athleteId, eventSlug, reference })`.
3. Resolver loads amount from App Management internal API (or env fallback map).
4. Inserts `AWARD_POINTS` transaction (positive `amountPoints`); increments `balancePoints`; duplicate `reference` is no-op.

## Product event slugs (starter)

| Slug | Prod hook |
|------|-----------|
| `athlete.created` | `POST /api/athlete/create` (new athlete) |
| `city_run.rsvp.going` | `POST /api/runs/[runId]/rsvp` when `going` |
| `run.attended` | `POST /api/runs/[runId]/checkin` |

`publishProductEvent` to App Management (email/lifecycle) stays **parallel** to ledger awards.

## Read API

`GET /api/me/points` — ledger total, breakdown by `eventSlug`, `estimatedUsdCentsEquiv` from config.

## Redeem (stub)

`POST /api/me/points/spend` — `REDEEMED_POINTS` transaction (negative `amountPoints`) when catalog exists; MVP documents shape only.

## Legacy

Pre-ledger `GET /api/me/points` counted RSVPs/check-ins — **replaced** by ledger-backed response (`ledgerBacked: true`).