# Run Huddle activations (Prod canon)

## Source of truth

**Prod `activation_opportunities`** is the single Run Huddle activation table (one slug, one public story). GSM yearly planning (`sponsorm_activations`) is **paused** — do not imprint GSM drafts into Prod.

## Workflow

- `phase`: `OPPORTUNITY` | `LIVE` | `CANCELLED` | `COMPLETED` (city-run style lifecycle on one row).
- Legacy `status` string may still be set for tooling; prefer `phase` for filters.
- `seededCityRunId`: draft `city_runs` seeds when `phase` is `LIVE` and `proposedDay` is set.

## Participation (no fork rows)

Brands, clubs, and stores **claim on the parent row**:

- Scalars: `leadSponsorName` + optional `leadSponsorBrandId`; `coordinatorName` + optional `coordinatorRunClubId`.
- Arrays: `participatingBrands`, `participatingClubs` (name string + optional FK per entry).
- Staff club snaps: `linkedClubs` JSON on the activation (god view editor).

Do **not** create `brand_activations` / `club_activations` rows for new claims. Those tables are legacy.

## Retired paths

| Path | Status |
|------|--------|
| GSM `POST .../activations/[id]/imprint` | **410** |
| Prod `POST .../staff/activation-opportunities/imprint` | **410** |
| Brand Engage local imprint | **410** |
| `POST .../join` (fork copy) | **410** — use `POST .../claim` |

## Create wizard (brand + staff)

Same payload, one Prod row: `name`, `concept`, `publicDescription`, `posterUrl`, `proposedDay`, `localStartTime`, `venueAddress`, `city`, `state`, `hostMode`, `hostStoreName`, `raceRegistryId?`, `invitedClubs[]`.

`description` is stored as `publicDescription || concept` for older readers. Concept is never public.

## Write lanes

| Actor | API |
|-------|-----|
| Staff | `POST/PATCH /api/staff/activation-opportunities` |
| Brand create | `POST /api/brand/activations/mine` (parent row; stamps lead + optional store) |
| Brand | `POST /api/brand/activations/opportunities/[slug]/claim` |
| Club leader | `POST /api/runclub/[slug]/leader/activations/claim` |
| Public read | `GET /api/public/activations/[slug]`, `GET /api/public/activation-opportunities` |

Auth: Firebase Bearer; staff adds `x-gofast-staff-id`; brand adds brand headers. No internal API key on human flows.

## Brand Engage

Proxy reads and claims to **Prod only**. Do not write `activation_opportunities` on the Brand Engage database.